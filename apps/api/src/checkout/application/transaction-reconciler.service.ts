import { Inject, Injectable, Logger } from '@nestjs/common';
import { ok, type Result } from '../../shared/result';
import type { TransactionDetails } from '../domain/transaction';
import { CHECKOUT_CONFIG, type CheckoutConfig } from './checkout.config';
import {
  PAYMENT_GATEWAY,
  type GatewayCharge,
  type GatewayError,
  type PaymentGateway,
} from './ports/payment-gateway.port';
import { TRANSACTION_REPOSITORY, type TransactionRepository } from './ports/transaction.repository';
import { TransactionSettler } from './transaction-settler.service';

/** Pasado este múltiplo del plazo de expiración sin poder verificarla, se pide revisión manual. */
const MANUAL_REVIEW_FACTOR = 4;

/**
 * Concilia una transacción PENDING con la pasarela, que es la fuente de verdad del resultado.
 * Si no hay cobro y pasó el plazo, la expira y devuelve el stock.
 */
@Injectable()
export class TransactionReconciler {
  private readonly logger = new Logger(TransactionReconciler.name);

  constructor(
    @Inject(TRANSACTION_REPOSITORY) private readonly transactions: TransactionRepository,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    @Inject(CHECKOUT_CONFIG) private readonly config: CheckoutConfig,
    private readonly settler: TransactionSettler,
  ) {}

  /**
   * Cobro que ya existe en la pasarela: por su id si lo tenemos y, si hubo un intento sin id
   * registrado (timeout, caída), por nuestra referencia. `null` = la pasarela no tiene cobro.
   */
  async findExistingCharge(
    details: TransactionDetails,
  ): Promise<Result<GatewayCharge | null, GatewayError>> {
    const { transaction } = details;
    if (transaction.gatewayTransactionId) {
      return this.gateway.getCharge(transaction.gatewayTransactionId);
    }
    if (!transaction.chargeAttemptedAt) {
      return ok(null);
    }
    const found = await this.gateway.findByReference(transaction.reference);
    if (found.ok && found.value) {
      await this.transactions.attachGatewayTransaction(
        transaction.id,
        found.value.gatewayTransactionId,
      );
    }
    return found;
  }

  async reconcile(details: TransactionDetails): Promise<TransactionDetails> {
    if (details.transaction.status !== 'PENDING') return details;

    const existing = await this.findExistingCharge(details);
    if (!existing.ok) {
      // La pasarela no responde: se conserva el estado, se rota el barrido y, si lleva demasiado
      // sin poder verificarse, se avisa. Nunca se cancela sin poder confirmar que no hubo cobro.
      await this.noteUnverified(details);
      return details;
    }
    if (existing.value) return this.settler.apply(details.transaction.id, existing.value);
    return this.expireIfStale(details);
  }

  private async noteUnverified(details: TransactionDetails): Promise<void> {
    const { transaction } = details;
    await this.transactions.markReconcileAttempt(transaction.id);
    const ageMs = Date.now() - transaction.createdAt.getTime();
    if (ageMs > this.config.expiryMs * MANUAL_REVIEW_FACTOR) {
      this.logger.error(
        `Transacción PENDING sin poder verificar en la pasarela: requiere revisión manual ` +
          `(transactionId=${transaction.id}, reference=${transaction.reference})`,
      );
    }
  }

  private async expireIfStale(details: TransactionDetails): Promise<TransactionDetails> {
    const { transaction } = details;
    const since = (transaction.chargeAttemptedAt ?? transaction.createdAt).getTime();
    if (Date.now() - since <= this.config.expiryMs) return details;
    // El cierre es condicional en la base: no pisa un pago que arrancó después de leer esta copia.
    return this.settler.expire(transaction.id, new Date(Date.now() - this.config.expiryMs));
  }
}

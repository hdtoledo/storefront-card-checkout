import { Inject, Injectable } from '@nestjs/common';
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

const EXPIRED_MESSAGE = 'La transacción expiró sin completar el pago.';

/**
 * Concilia una transacción PENDING con la pasarela, que es la fuente de verdad del resultado.
 * Si no hay cobro y pasó el plazo, la expira y devuelve el stock.
 */
@Injectable()
export class TransactionReconciler {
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
    // Si la pasarela no responde se devuelve el estado actual; otro intento lo reconcilia.
    if (!existing.ok) return details;
    if (existing.value) return this.settler.apply(details.transaction.id, existing.value);
    return this.expireIfStale(details);
  }

  private async expireIfStale(details: TransactionDetails): Promise<TransactionDetails> {
    const { transaction } = details;
    const since = (transaction.chargeAttemptedAt ?? transaction.createdAt).getTime();
    return Date.now() - since > this.config.expiryMs
      ? this.settler.close(transaction.id, EXPIRED_MESSAGE)
      : details;
  }
}

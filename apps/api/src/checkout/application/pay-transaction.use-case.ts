import { Inject, Injectable } from '@nestjs/common';
import { domainError, type DomainError } from '../../shared/domain-error';
import { andThen, err, ok, type Result } from '../../shared/result';
import type { TransactionDetails } from '../domain/transaction';
import { CHECKOUT_CONFIG, type CheckoutConfig } from './checkout.config';
import {
  PAYMENT_GATEWAY,
  type GatewayCharge,
  type PaymentGateway,
} from './ports/payment-gateway.port';
import { SLEEPER, type Sleeper } from './ports/sleeper.port';
import { TRANSACTION_REPOSITORY, type TransactionRepository } from './ports/transaction.repository';
import { TransactionReconciler } from './transaction-reconciler.service';
import { TransactionSettler } from './transaction-settler.service';

export interface PayTransactionCommand {
  readonly transactionId: string;
  readonly cardToken: string;
  readonly installments: number;
}

/** `in-flight`: otra solicitud ya tiene el cobro en curso; no se cobra, solo se informa el estado. */
type ChargeOutcome =
  | { readonly kind: 'charged'; readonly charge: GatewayCharge }
  | { readonly kind: 'in-flight' };

/**
 * Paso 2 del checkout: reserva stock, cobra en la pasarela, sondea el resultado y cierra la
 * transacción (asigna la entrega o repone el stock).
 *
 * Nunca cobra dos veces: antes de llamar a la pasarela se reclama el intento de forma atómica
 * (solo una solicitud lo gana) y, si hubo un intento previo incierto, se busca primero el cobro
 * en la pasarela por su referencia.
 */
@Injectable()
export class PayTransactionUseCase {
  constructor(
    @Inject(TRANSACTION_REPOSITORY) private readonly transactions: TransactionRepository,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    @Inject(SLEEPER) private readonly sleeper: Sleeper,
    @Inject(CHECKOUT_CONFIG) private readonly config: CheckoutConfig,
    private readonly settler: TransactionSettler,
    private readonly reconciler: TransactionReconciler,
  ) {}

  execute(command: PayTransactionCommand): Promise<Result<TransactionDetails, DomainError>> {
    return andThen(this.load(command.transactionId), (details) =>
      details.transaction.status === 'PENDING' ? this.pay(details, command) : ok(details),
    );
  }

  private pay(
    details: TransactionDetails,
    command: PayTransactionCommand,
  ): Promise<Result<TransactionDetails, DomainError>> {
    return andThen(this.reserveStock(details), () =>
      andThen(this.charge(details, command), (outcome) => this.settle(details, outcome)),
    );
  }

  private async load(transactionId: string): Promise<Result<TransactionDetails, DomainError>> {
    const details = await this.transactions.findById(transactionId);
    return details ? ok(details) : err(domainError('TRANSACTION_NOT_FOUND'));
  }

  private async reserveStock(details: TransactionDetails): Promise<Result<true, DomainError>> {
    const reserved = await this.transactions.reserveStock(details.transaction.id);
    return reserved ? ok(true) : err(domainError('OUT_OF_STOCK'));
  }

  private async charge(
    details: TransactionDetails,
    command: PayTransactionCommand,
  ): Promise<Result<ChargeOutcome, DomainError>> {
    // Un cobro que ya existe en la pasarela (intento previo con timeout, reintento) se adopta.
    const existing = await this.reconciler.findExistingCharge(details);
    if (!existing.ok) return err(domainError('PAYMENT_PROVIDER_UNAVAILABLE'));
    if (existing.value) return ok({ kind: 'charged', charge: existing.value });

    return this.startCharge(details, command);
  }

  private async startCharge(
    details: TransactionDetails,
    command: PayTransactionCommand,
  ): Promise<Result<ChargeOutcome, DomainError>> {
    const { transaction, customer } = details;

    const claimed = await this.transactions.claimCharge(
      transaction.id,
      new Date(Date.now() - this.config.claimStaleMs),
    );
    if (!claimed) return ok({ kind: 'in-flight' });

    const charged = await this.gateway.charge({
      reference: transaction.reference,
      amountInCents: transaction.totalCents,
      customerEmail: customer.email,
      cardToken: command.cardToken,
      installments: command.installments,
    });

    if (!charged.ok) {
      if (charged.error.kind === 'REJECTED') {
        // Aquí ya se verificó que no existe cobro por esta referencia: el rechazo es definitivo.
        await this.settler.close(transaction.id, 'No se pudo procesar el pago con los datos enviados.');
        return err(domainError('PAYMENT_DATA_REJECTED'));
      }
      // Resultado incierto: queda el reclamo; la reconciliación por referencia lo resuelve.
      return err(domainError('PAYMENT_PROVIDER_UNAVAILABLE'));
    }

    await this.transactions.attachGatewayTransaction(
      transaction.id,
      charged.value.gatewayTransactionId,
    );
    return ok({ kind: 'charged', charge: charged.value });
  }

  private async settle(
    details: TransactionDetails,
    outcome: ChargeOutcome,
  ): Promise<Result<TransactionDetails, DomainError>> {
    if (outcome.kind === 'in-flight') {
      return this.load(details.transaction.id);
    }

    const { charge } = outcome;
    const startedAt = Date.now();
    let current = charge;
    for (
      let attempt = 0;
      current.status === 'PENDING' &&
      attempt < this.config.pollAttempts &&
      Date.now() - startedAt < this.config.pollDeadlineMs;
      attempt++
    ) {
      await this.sleeper.sleep(this.config.pollIntervalMs);
      const polled = await this.gateway.getCharge(charge.gatewayTransactionId);
      if (!polled.ok) break; // la consulta posterior (GET) lo reconcilia
      current = polled.value;
    }
    return ok(await this.settler.apply(details.transaction.id, current));
  }
}

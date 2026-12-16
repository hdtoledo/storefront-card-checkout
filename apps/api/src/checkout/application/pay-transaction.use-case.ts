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
import { TransactionSettler } from './transaction-settler.service';

export interface PayTransactionCommand {
  readonly transactionId: string;
  readonly cardToken: string;
  readonly installments: number;
}

/**
 * Paso 2 del checkout: reserva stock, cobra en la pasarela, sondea el resultado y cierra la
 * transacción (asigna la entrega o repone el stock). Reintentar es seguro: una transacción ya
 * cerrada se devuelve tal cual y una ya enviada a la pasarela solo se consulta, no se cobra otra vez.
 */
@Injectable()
export class PayTransactionUseCase {
  constructor(
    @Inject(TRANSACTION_REPOSITORY) private readonly transactions: TransactionRepository,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    @Inject(SLEEPER) private readonly sleeper: Sleeper,
    @Inject(CHECKOUT_CONFIG) private readonly config: CheckoutConfig,
    private readonly settler: TransactionSettler,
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
      andThen(this.charge(details, command), (charge) => this.settle(details, charge)),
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
  ): Promise<Result<GatewayCharge, DomainError>> {
    const { transaction, customer } = details;

    // Ya se envió a la pasarela en un intento anterior: solo consultar, nunca cobrar dos veces.
    if (transaction.gatewayTransactionId) {
      const existing = await this.gateway.getCharge(transaction.gatewayTransactionId);
      return existing.ok ? existing : err(domainError('PAYMENT_PROVIDER_UNAVAILABLE'));
    }

    const charged = await this.gateway.charge({
      reference: transaction.reference,
      amountInCents: transaction.totalCents,
      customerEmail: customer.email,
      cardToken: command.cardToken,
      installments: command.installments,
    });

    if (!charged.ok) {
      if (charged.error.kind === 'REJECTED') {
        await this.settler.close(transaction.id, 'No se pudo procesar el pago con los datos enviados.');
        return err(domainError('PAYMENT_DATA_REJECTED'));
      }
      // Resultado incierto: se conserva PENDING y la reserva; un reintento o la consulta lo resuelven.
      return err(domainError('PAYMENT_PROVIDER_UNAVAILABLE'));
    }

    await this.transactions.attachGatewayTransaction(
      transaction.id,
      charged.value.gatewayTransactionId,
    );
    return ok(charged.value);
  }

  private async settle(
    details: TransactionDetails,
    initial: GatewayCharge,
  ): Promise<Result<TransactionDetails, DomainError>> {
    let current = initial;
    for (let attempt = 0; current.status === 'PENDING' && attempt < this.config.pollAttempts; attempt++) {
      await this.sleeper.sleep(this.config.pollIntervalMs);
      const polled = await this.gateway.getCharge(initial.gatewayTransactionId);
      if (!polled.ok) break; // la consulta posterior (GET) lo reconcilia
      current = polled.value;
    }
    return ok(await this.settler.apply(details.transaction.id, current));
  }
}

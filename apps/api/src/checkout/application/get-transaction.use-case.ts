import { Inject, Injectable } from '@nestjs/common';
import { domainError, type DomainError } from '../../shared/domain-error';
import { andThen, err, ok, type Result } from '../../shared/result';
import type { TransactionDetails } from '../domain/transaction';
import { PAYMENT_GATEWAY, type PaymentGateway } from './ports/payment-gateway.port';
import { TRANSACTION_REPOSITORY, type TransactionRepository } from './ports/transaction.repository';
import { TransactionSettler } from './transaction-settler.service';

/**
 * Consulta una transacción. Si sigue PENDING y ya está en la pasarela, la reconcilia: la fuente
 * de verdad del resultado es la pasarela, no la redirección del navegador.
 */
@Injectable()
export class GetTransactionUseCase {
  constructor(
    @Inject(TRANSACTION_REPOSITORY) private readonly transactions: TransactionRepository,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    private readonly settler: TransactionSettler,
  ) {}

  execute(transactionId: string): Promise<Result<TransactionDetails, DomainError>> {
    return andThen(this.load(transactionId), (details) => this.reconcile(details));
  }

  private async load(transactionId: string): Promise<Result<TransactionDetails, DomainError>> {
    const details = await this.transactions.findById(transactionId);
    return details ? ok(details) : err(domainError('TRANSACTION_NOT_FOUND'));
  }

  private async reconcile(details: TransactionDetails): Promise<Result<TransactionDetails, DomainError>> {
    const { transaction } = details;
    if (transaction.status !== 'PENDING' || !transaction.gatewayTransactionId) {
      return ok(details);
    }
    const charge = await this.gateway.getCharge(transaction.gatewayTransactionId);
    // Si la pasarela no responde se devuelve el estado actual (PENDING); el cliente reintenta.
    return ok(charge.ok ? await this.settler.apply(transaction.id, charge.value) : details);
  }
}

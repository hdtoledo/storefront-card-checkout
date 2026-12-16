import { Inject, Injectable } from '@nestjs/common';
import { domainError, type DomainError } from '../../shared/domain-error';
import { andThen, err, ok, type Result } from '../../shared/result';
import type { TransactionDetails } from '../domain/transaction';
import { TRANSACTION_REPOSITORY, type TransactionRepository } from './ports/transaction.repository';
import { TransactionReconciler } from './transaction-reconciler.service';

/**
 * Consulta una transacción. Si sigue PENDING la reconcilia con la pasarela: la fuente de verdad
 * del resultado es la pasarela, no la redirección del navegador.
 */
@Injectable()
export class GetTransactionUseCase {
  constructor(
    @Inject(TRANSACTION_REPOSITORY) private readonly transactions: TransactionRepository,
    private readonly reconciler: TransactionReconciler,
  ) {}

  execute(transactionId: string): Promise<Result<TransactionDetails, DomainError>> {
    return andThen(this.load(transactionId), async (details) =>
      ok(await this.reconciler.reconcile(details)),
    );
  }

  private async load(transactionId: string): Promise<Result<TransactionDetails, DomainError>> {
    const details = await this.transactions.findById(transactionId);
    return details ? ok(details) : err(domainError('TRANSACTION_NOT_FOUND'));
  }
}

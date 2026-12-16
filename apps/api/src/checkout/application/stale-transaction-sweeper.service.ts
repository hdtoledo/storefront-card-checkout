import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CHECKOUT_CONFIG, type CheckoutConfig } from './checkout.config';
import { TRANSACTION_REPOSITORY, type TransactionRepository } from './ports/transaction.repository';
import { TransactionReconciler } from './transaction-reconciler.service';

const BATCH_SIZE = 50;

/**
 * Barrido periódico: reconcilia las transacciones PENDING que nadie consulta (cliente que cerró
 * la pestaña, caída entre reservar y cobrar) para no dejar stock reservado ni cobros sin cerrar.
 * Es idempotente, así que varias réplicas pueden ejecutarlo a la vez.
 */
@Injectable()
export class StaleTransactionSweeper implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StaleTransactionSweeper.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    @Inject(TRANSACTION_REPOSITORY) private readonly transactions: TransactionRepository,
    @Inject(CHECKOUT_CONFIG) private readonly config: CheckoutConfig,
    private readonly reconciler: TransactionReconciler,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.sweep(), this.config.sweepIntervalMs);
    this.timer.unref(); // no mantiene vivo el proceso
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  async sweep(): Promise<number> {
    try {
      const stale = await this.transactions.findStale(
        new Date(Date.now() - this.config.sweepAgeMs),
        BATCH_SIZE,
      );
      for (const details of stale) {
        await this.reconciler.reconcile(details);
      }
      return stale.length;
    } catch (error) {
      // El barrido nunca debe tumbar el proceso; el siguiente ciclo reintenta.
      this.logger.error('Falló el barrido de transacciones', error instanceof Error ? error.stack : undefined);
      return 0;
    }
  }
}

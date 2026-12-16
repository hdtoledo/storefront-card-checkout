import { Inject, Injectable } from '@nestjs/common';
import { fromGatewayStatus, planOutcome, type TransactionDetails } from '../domain/transaction';
import type { GatewayCharge } from './ports/payment-gateway.port';
import { TRANSACTION_REPOSITORY, type TransactionRepository } from './ports/transaction.repository';

const MAX_MESSAGE_LENGTH = 200;
const EXPIRED_MESSAGE = 'La transacción expiró sin completar el pago.';

/**
 * Aplica el resultado de la pasarela a la transacción: la cierra, asigna o cancela la
 * entrega y repone el stock si falló. Es idempotente: cerrar dos veces no duplica efectos.
 */
@Injectable()
export class TransactionSettler {
  constructor(@Inject(TRANSACTION_REPOSITORY) private readonly transactions: TransactionRepository) {}

  async apply(transactionId: string, charge: GatewayCharge): Promise<TransactionDetails> {
    const status = fromGatewayStatus(charge.status);
    if (status === 'PENDING') {
      return this.reload(transactionId);
    }
    return this.transactions.finalize({
      transactionId,
      status,
      statusMessage: charge.statusMessage?.slice(0, MAX_MESSAGE_LENGTH) ?? null,
      ...planOutcome(status),
    });
  }

  /** Cierra como ERROR (p. ej. la pasarela rechazó los datos de entrada). */
  close(transactionId: string, statusMessage: string): Promise<TransactionDetails> {
    return this.transactions.finalize({
      transactionId,
      status: 'ERROR',
      statusMessage,
      ...planOutcome('ERROR'),
    });
  }

  /**
   * Expira por inactividad. El cierre es condicional en la base: si entretanto se reclamó o
   * registró un cobro, no cierra y devuelve el estado actual (nunca cancela un pago en curso).
   */
  expire(transactionId: string, staleBefore: Date): Promise<TransactionDetails> {
    return this.transactions.finalize({
      transactionId,
      status: 'ERROR',
      statusMessage: EXPIRED_MESSAGE,
      ...planOutcome('ERROR'),
      onlyIfStaleBefore: staleBefore,
    });
  }

  private async reload(transactionId: string): Promise<TransactionDetails> {
    const details = await this.transactions.findById(transactionId);
    if (!details) throw new Error('La transacción desapareció durante el cierre');
    return details;
  }
}

import type { Amounts } from '../../domain/money';
import type { DeliveryStatus, FinalStatus, TransactionDetails } from '../../domain/transaction';

export interface NewCheckout {
  readonly idempotencyKey: string;
  readonly reference: string;
  readonly productId: string;
  readonly quantity: number;
  readonly amounts: Amounts;
  readonly customer: { fullName: string; email: string; phone: string };
  readonly delivery: { address: string; city: string; region: string; phone: string };
}

export interface FinalizeCommand {
  readonly transactionId: string;
  readonly status: FinalStatus;
  readonly statusMessage: string | null;
  readonly deliveryStatus: DeliveryStatus;
  readonly releaseStock: boolean;
}

export interface TransactionRepository {
  /** Crea cliente, transacción PENDING y entrega en una sola transacción; idempotente por clave. */
  createIfAbsent(input: NewCheckout): Promise<{ details: TransactionDetails; created: boolean }>;
  findById(id: string): Promise<TransactionDetails | null>;
  /** Descuenta stock de forma atómica. Idempotente: si ya estaba reservado devuelve true. */
  reserveStock(transactionId: string): Promise<boolean>;
  attachGatewayTransaction(transactionId: string, gatewayTransactionId: string): Promise<void>;
  /** Cierra la transacción solo si sigue PENDING; si ya estaba cerrada devuelve el estado actual. */
  finalize(command: FinalizeCommand): Promise<TransactionDetails>;
}

export const TRANSACTION_REPOSITORY = Symbol('TRANSACTION_REPOSITORY');

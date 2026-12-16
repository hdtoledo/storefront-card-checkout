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
  /**
   * Solo para expirar: cierra únicamente si en la base sigue PENDING, sin cobro registrado y sin
   * ningún intento de cobro posterior a esta fecha. Serializa la expiración con `claimCharge`.
   */
  readonly onlyIfStaleBefore?: Date;
}

export interface TransactionRepository {
  /** Crea cliente, transacción PENDING y entrega en una sola transacción; idempotente por clave. */
  createIfAbsent(input: NewCheckout): Promise<{ details: TransactionDetails; created: boolean }>;
  findById(id: string): Promise<TransactionDetails | null>;
  findByIdempotencyKey(idempotencyKey: string): Promise<TransactionDetails | null>;
  /** PENDING creadas antes de `olderThan`, las más antiguas primero (para el barrido). */
  findStale(olderThan: Date, limit: number): Promise<TransactionDetails[]>;
  /**
   * Reclama el intento de cobro de forma atómica: solo una solicitud lo gana y puede llamar a la
   * pasarela. Un reclamo anterior a `staleBefore` se considera abandonado y puede volver a reclamarse.
   */
  claimCharge(transactionId: string, staleBefore: Date): Promise<boolean>;
  /** Marca un intento de reconciliación para que el barrido rote y no se estanque en las mismas filas. */
  markReconcileAttempt(transactionId: string): Promise<void>;
  /** Descuenta stock de forma atómica. Idempotente: si ya estaba reservado devuelve true. */
  reserveStock(transactionId: string): Promise<boolean>;
  attachGatewayTransaction(transactionId: string, gatewayTransactionId: string): Promise<void>;
  /** Cierra la transacción solo si sigue PENDING; si ya estaba cerrada devuelve el estado actual. */
  finalize(command: FinalizeCommand): Promise<TransactionDetails>;
}

export const TRANSACTION_REPOSITORY = Symbol('TRANSACTION_REPOSITORY');

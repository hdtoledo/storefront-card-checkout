import { randomUUID } from 'node:crypto';
import type { Amounts } from './money';

export type TransactionStatus = 'PENDING' | 'APPROVED' | 'DECLINED' | 'ERROR';
export type FinalStatus = Exclude<TransactionStatus, 'PENDING'>;
export type DeliveryStatus = 'AWAITING_PAYMENT' | 'READY_TO_SHIP' | 'CANCELLED';

/** Estados que informa la pasarela. VOIDED solo existe en tarjetas anuladas. */
export type GatewayStatus = 'PENDING' | 'APPROVED' | 'DECLINED' | 'VOIDED' | 'ERROR';

export interface Customer {
  readonly id: string;
  readonly fullName: string;
  readonly email: string;
  readonly phone: string;
}

export interface Delivery {
  readonly id: string;
  readonly transactionId: string;
  readonly productId: string;
  readonly quantity: number;
  readonly address: string;
  readonly city: string;
  readonly region: string;
  readonly phone: string;
  readonly status: DeliveryStatus;
}

export interface Transaction extends Amounts {
  readonly id: string;
  readonly reference: string;
  readonly productId: string;
  readonly customerId: string;
  readonly quantity: number;
  readonly status: TransactionStatus;
  readonly statusMessage: string | null;
  readonly gatewayTransactionId: string | null;
  readonly stockReserved: boolean;
  /** Cuándo se reclamó el intento de cobro; null si nunca se intentó cobrar. */
  readonly chargeAttemptedAt: Date | null;
  readonly createdAt: Date;
}

export interface TransactionDetails {
  readonly transaction: Transaction;
  readonly customer: Customer;
  readonly delivery: Delivery;
  readonly product: { readonly id: string; readonly name: string; readonly imageUrl: string };
}

export interface OutcomePlan {
  readonly deliveryStatus: DeliveryStatus;
  readonly releaseStock: boolean;
}

/** Aprobado: el producto queda asignado a la entrega. Fallido: se cancela y se devuelve el stock. */
export function planOutcome(status: FinalStatus): OutcomePlan {
  return status === 'APPROVED'
    ? { deliveryStatus: 'READY_TO_SHIP', releaseStock: false }
    : { deliveryStatus: 'CANCELLED', releaseStock: true };
}

export function fromGatewayStatus(status: GatewayStatus): TransactionStatus {
  switch (status) {
    case 'APPROVED':
      return 'APPROVED';
    case 'DECLINED':
      return 'DECLINED';
    case 'PENDING':
      return 'PENDING';
    default:
      return 'ERROR';
  }
}

export const newReference = (): string => `ORD-${randomUUID().replaceAll('-', '')}`;

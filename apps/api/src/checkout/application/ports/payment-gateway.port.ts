import type { Result } from '../../../shared/result';
import type { GatewayStatus } from '../../domain/transaction';

export interface ChargeRequest {
  readonly reference: string;
  readonly amountInCents: number;
  readonly customerEmail: string;
  readonly cardToken: string;
  readonly installments: number;
}

export interface GatewayCharge {
  readonly gatewayTransactionId: string;
  readonly status: GatewayStatus;
  readonly statusMessage: string | null;
}

/**
 * UNAVAILABLE: la pasarela no respondió o falló (resultado incierto: no se sabe si cobró).
 * REJECTED: la pasarela rechazó los datos de entrada (token inválido, referencia repetida…).
 */
export type GatewayError = { readonly kind: 'UNAVAILABLE' } | { readonly kind: 'REJECTED' };

export interface PaymentGateway {
  charge(request: ChargeRequest): Promise<Result<GatewayCharge, GatewayError>>;
  getCharge(gatewayTransactionId: string): Promise<Result<GatewayCharge, GatewayError>>;
}

export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

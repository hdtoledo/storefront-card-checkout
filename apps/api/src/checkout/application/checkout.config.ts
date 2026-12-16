export interface CheckoutConfig {
  readonly baseFeeCents: number;
  readonly deliveryFeeCents: number;
  /** Sondeos al cobrar antes de devolver PENDING al cliente. */
  readonly pollAttempts: number;
  readonly pollIntervalMs: number;
}

export const CHECKOUT_CONFIG = Symbol('CHECKOUT_CONFIG');

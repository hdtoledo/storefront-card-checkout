export interface CheckoutConfig {
  readonly baseFeeCents: number;
  readonly deliveryFeeCents: number;
  /** Sondeos al cobrar antes de devolver PENDING al cliente. */
  readonly pollAttempts: number;
  readonly pollIntervalMs: number;
  /** Tiempo máximo total de sondeo: la solicitud debe responder antes del timeout del balanceador. */
  readonly pollDeadlineMs: number;
  /** Un reclamo de cobro más viejo que esto se considera abandonado y puede reclamarse de nuevo. */
  readonly claimStaleMs: number;
  /** Una transacción PENDING sin cobro en la pasarela expira (y repone stock) pasado este tiempo. */
  readonly expiryMs: number;
  /** El barrido reconcilia las PENDING más antiguas que esto. */
  readonly sweepAgeMs: number;
  readonly sweepIntervalMs: number;
}

export const CHECKOUT_CONFIG = Symbol('CHECKOUT_CONFIG');

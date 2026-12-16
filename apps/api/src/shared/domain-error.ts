export type DomainErrorCode =
  | 'PRODUCT_NOT_FOUND'
  | 'TRANSACTION_NOT_FOUND'
  | 'INVALID_QUANTITY'
  | 'AMOUNT_TOO_LARGE'
  | 'OUT_OF_STOCK'
  | 'IDEMPOTENCY_CONFLICT'
  | 'PAYMENT_PROVIDER_UNAVAILABLE'
  | 'PAYMENT_DATA_REJECTED';

export interface DomainError {
  readonly code: DomainErrorCode;
}

export const domainError = (code: DomainErrorCode): DomainError => ({ code });

import { HttpException, HttpStatus } from '@nestjs/common';
import type { DomainError, DomainErrorCode } from '../../shared/domain-error';
import type { Result } from '../../shared/result';

const STATUS_BY_CODE: Record<DomainErrorCode, HttpStatus> = {
  PRODUCT_NOT_FOUND: HttpStatus.NOT_FOUND,
  TRANSACTION_NOT_FOUND: HttpStatus.NOT_FOUND,
  INVALID_QUANTITY: HttpStatus.UNPROCESSABLE_ENTITY,
  AMOUNT_TOO_LARGE: HttpStatus.UNPROCESSABLE_ENTITY,
  OUT_OF_STOCK: HttpStatus.CONFLICT,
  IDEMPOTENCY_CONFLICT: HttpStatus.CONFLICT,
  PAYMENT_DATA_REJECTED: HttpStatus.UNPROCESSABLE_ENTITY,
  PAYMENT_PROVIDER_UNAVAILABLE: HttpStatus.BAD_GATEWAY,
};

/**
 * Borde HTTP del ROP: un Err de dominio se convierte en HttpException con su
 * `code`; el filtro global lo serializa en el formato estándar.
 */
export function unwrapResult<T>(result: Result<T, DomainError>): T {
  if (result.ok) return result.value;
  throw new HttpException({ code: result.error.code }, STATUS_BY_CODE[result.error.code]);
}

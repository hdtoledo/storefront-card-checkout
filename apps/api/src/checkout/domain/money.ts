import { domainError, type DomainError } from '../../shared/domain-error';
import { err, ok, type Result } from '../../shared/result';

export const MAX_QUANTITY = 10;
/** Tope de las columnas Int de 32 bits (centavos): evita un 500 por desbordamiento. */
export const MAX_TOTAL_CENTS = 2_000_000_000;

export interface Amounts {
  readonly productAmountCents: number;
  readonly baseFeeCents: number;
  readonly deliveryFeeCents: number;
  readonly totalCents: number;
}

interface AmountInput {
  readonly unitPriceCents: number;
  readonly quantity: number;
  readonly baseFeeCents: number;
  readonly deliveryFeeCents: number;
}

/** Producto + tarifa base (siempre) + envío. Todo en centavos enteros, calculado en el servidor. */
export function computeAmounts(input: AmountInput): Result<Amounts, DomainError> {
  const { unitPriceCents, quantity, baseFeeCents, deliveryFeeCents } = input;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
    return err(domainError('INVALID_QUANTITY'));
  }
  const productAmountCents = unitPriceCents * quantity;
  const totalCents = productAmountCents + baseFeeCents + deliveryFeeCents;
  if (totalCents > MAX_TOTAL_CENTS) {
    return err(domainError('AMOUNT_TOO_LARGE'));
  }
  return ok({ productAmountCents, baseFeeCents, deliveryFeeCents, totalCents });
}

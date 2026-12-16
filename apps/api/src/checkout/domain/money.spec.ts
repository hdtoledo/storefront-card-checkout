import { computeAmounts, MAX_QUANTITY, MAX_TOTAL_CENTS } from './money';

const base = { unitPriceCents: 1_000_000, baseFeeCents: 300_000, deliveryFeeCents: 800_000 };

describe('computeAmounts', () => {
  it('suma producto, tarifa base y envío en centavos enteros', () => {
    expect(computeAmounts({ ...base, quantity: 2 })).toEqual({
      ok: true,
      value: {
        productAmountCents: 2_000_000,
        baseFeeCents: 300_000,
        deliveryFeeCents: 800_000,
        totalCents: 3_100_000,
      },
    });
  });

  it('acepta un total exactamente igual al tope', () => {
    const result = computeAmounts({
      unitPriceCents: MAX_TOTAL_CENTS - base.baseFeeCents - base.deliveryFeeCents,
      baseFeeCents: base.baseFeeCents,
      deliveryFeeCents: base.deliveryFeeCents,
      quantity: 1,
    });

    expect(result).toMatchObject({ ok: true, value: { totalCents: MAX_TOTAL_CENTS } });
  });

  it('rechaza un total por encima del tope con AMOUNT_TOO_LARGE', () => {
    const result = computeAmounts({
      unitPriceCents: MAX_TOTAL_CENTS - base.baseFeeCents - base.deliveryFeeCents + 1,
      baseFeeCents: base.baseFeeCents,
      deliveryFeeCents: base.deliveryFeeCents,
      quantity: 1,
    });

    expect(result).toEqual({ ok: false, error: { code: 'AMOUNT_TOO_LARGE' } });
  });

  it('acepta la cantidad máxima', () => {
    expect(computeAmounts({ ...base, quantity: MAX_QUANTITY }).ok).toBe(true);
  });

  it.each([0, -1, 1.5, MAX_QUANTITY + 1, Number.NaN])('rechaza la cantidad %p', (quantity) => {
    expect(computeAmounts({ ...base, quantity })).toEqual({
      ok: false,
      error: { code: 'INVALID_QUANTITY' },
    });
  });
});

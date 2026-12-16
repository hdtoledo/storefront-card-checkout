import { computeAmounts, MAX_QUANTITY } from './money';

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

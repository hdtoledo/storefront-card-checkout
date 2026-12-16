import type { TransactionDetails } from '../domain/transaction';
import { maskEmail, toDeliveryView, toTransactionView } from './transaction.view';

const details: TransactionDetails = {
  transaction: {
    id: 'tx-1',
    reference: 'ORD-abc',
    productId: 'p-1',
    customerId: 'c-1',
    quantity: 2,
    productAmountCents: 1_000_000,
    baseFeeCents: 300_000,
    deliveryFeeCents: 500_000,
    totalCents: 1_800_000,
    status: 'PENDING',
    statusMessage: null,
    gatewayTransactionId: 'gw-secret-1',
    stockReserved: true,
    chargeAttemptedAt: null,
    createdAt: new Date('2026-01-02T03:04:05.000Z'),
  },
  customer: { id: 'c-1', fullName: 'Ana Pérez', email: 'ana@example.com', phone: '+573001112233' },
  delivery: {
    id: 'd-1',
    transactionId: 'tx-1',
    productId: 'p-1',
    quantity: 2,
    address: 'Calle 1 # 2-3',
    city: 'Bogotá',
    region: 'Cundinamarca',
    phone: '+573009998877',
    status: 'AWAITING_PAYMENT',
  },
  product: { id: 'p-1', name: 'Camiseta', imageUrl: 'https://example.com/a.png' },
};

describe('maskEmail', () => {
  it('enmascara la parte local', () => {
    expect(maskEmail('ana@example.com')).toBe('a***@example.com');
  });

  it('no revienta con entrada sin arroba', () => {
    expect(maskEmail('sinarroba')).toBe('s***@');
    expect(maskEmail('')).toBe('***@');
  });
});

describe('toTransactionView', () => {
  const view = toTransactionView(details);

  it('mapea montos, producto, entrega y fecha ISO', () => {
    expect(view).toEqual({
      id: 'tx-1',
      reference: 'ORD-abc',
      status: 'PENDING',
      statusMessage: null,
      quantity: 2,
      amounts: {
        productCents: 1_000_000,
        baseFeeCents: 300_000,
        deliveryFeeCents: 500_000,
        totalCents: 1_800_000,
      },
      product: details.product,
      customer: { fullName: 'Ana Pérez', email: 'a***@example.com' },
      delivery: {
        id: 'd-1',
        status: 'AWAITING_PAYMENT',
        address: 'Calle 1 # 2-3',
        city: 'Bogotá',
        region: 'Cundinamarca',
      },
      createdAt: '2026-01-02T03:04:05.000Z',
    });
  });

  it('no expone gatewayTransactionId, teléfonos ni el correo completo', () => {
    const serialized = JSON.stringify(view);

    expect(serialized).not.toContain('gw-secret-1');
    expect(serialized).not.toContain('gatewayTransactionId');
    expect(serialized).not.toContain('+57300');
    expect(serialized).not.toContain('ana@example.com');
  });
});

describe('toDeliveryView', () => {
  it('mapea la entrega sin teléfono', () => {
    const view = toDeliveryView(details);

    expect(view).toEqual({
      id: 'd-1',
      transactionId: 'tx-1',
      status: 'AWAITING_PAYMENT',
      productId: 'p-1',
      quantity: 2,
      address: 'Calle 1 # 2-3',
      city: 'Bogotá',
      region: 'Cundinamarca',
    });
    expect(view).not.toHaveProperty('phone');
  });
});

import type { Product } from '../catalog/domain/product';
import type { ProductRepository } from '../catalog/application/ports/product.repository';
import type { CheckoutConfig } from '../checkout/application/checkout.config';
import type { PaymentGateway } from '../checkout/application/ports/payment-gateway.port';
import type { Sleeper } from '../checkout/application/ports/sleeper.port';
import type { TransactionRepository } from '../checkout/application/ports/transaction.repository';
import type { Delivery, Transaction, TransactionDetails } from '../checkout/domain/transaction';

export const checkoutConfig: CheckoutConfig = {
  baseFeeCents: 300_000,
  deliveryFeeCents: 800_000,
  pollAttempts: 3,
  pollIntervalMs: 10,
  pollDeadlineMs: 60_000,
  claimStaleMs: 45_000,
  expiryMs: 15 * 60_000,
  sweepAgeMs: 2 * 60_000,
  sweepIntervalMs: 60_000,
};

export const makeProduct = (overrides: Partial<Product> = {}): Product => ({
  id: 'product-1',
  name: 'Teclado',
  description: 'Teclado mecánico',
  priceCents: 1_000_000,
  stock: 5,
  imageUrl: '/products/keyboard.svg',
  ...overrides,
});

interface DetailsOverrides {
  transaction?: Partial<Transaction>;
  delivery?: Partial<Delivery>;
}

export function makeDetails(overrides: DetailsOverrides = {}): TransactionDetails {
  return {
    transaction: {
      id: 'tx-1',
      reference: 'ORD-abc',
      productId: 'product-1',
      customerId: 'customer-1',
      quantity: 2,
      productAmountCents: 2_000_000,
      baseFeeCents: 300_000,
      deliveryFeeCents: 800_000,
      totalCents: 3_100_000,
      status: 'PENDING',
      statusMessage: null,
      gatewayTransactionId: null,
      stockReserved: false,
      chargeAttemptedAt: null,
      createdAt: new Date('2026-12-16T10:00:00.000Z'),
      ...overrides.transaction,
    },
    customer: { id: 'customer-1', fullName: 'Ana Pérez', email: 'ana@example.com', phone: '3001234567' },
    delivery: {
      id: 'delivery-1',
      transactionId: 'tx-1',
      productId: 'product-1',
      quantity: 2,
      address: 'Calle 1 # 2-3',
      city: 'Medellín',
      region: 'Antioquia',
      phone: '3001234567',
      status: 'AWAITING_PAYMENT',
      ...overrides.delivery,
    },
    product: { id: 'product-1', name: 'Teclado', imageUrl: '/products/keyboard.svg' },
  };
}

export const makeTransactionRepo = (): jest.Mocked<TransactionRepository> => ({
  createIfAbsent: jest.fn(),
  findById: jest.fn(),
  findByIdempotencyKey: jest.fn(),
  findStale: jest.fn(),
  claimCharge: jest.fn(),
  markReconcileAttempt: jest.fn(),
  reserveStock: jest.fn(),
  attachGatewayTransaction: jest.fn(),
  finalize: jest.fn(),
});

export const makeGateway = (): jest.Mocked<PaymentGateway> => ({
  charge: jest.fn(),
  getCharge: jest.fn(),
  findByReference: jest.fn(),
});

export const makeProductRepo = (): jest.Mocked<ProductRepository> => ({
  list: jest.fn(),
  findById: jest.fn(),
});

export const makeSleeper = (): jest.Mocked<Sleeper> => ({ sleep: jest.fn().mockResolvedValue(undefined) });

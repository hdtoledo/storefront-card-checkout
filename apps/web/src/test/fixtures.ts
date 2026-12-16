import { initialCheckoutState, type CheckoutState } from '../features/checkout/checkoutSlice'
import type { Product, Quote, TransactionStatus, TransactionView } from '../lib/schemas'

export const makeProduct = (overrides: Partial<Product> = {}): Product => ({
  id: 'p1',
  name: 'Teclado mecánico',
  description: 'Teclado con switches lineales',
  priceCents: 3_100_000,
  stock: 20,
  imageUrl: '/products/p1.svg',
  ...overrides,
})

export const makeQuote = (overrides: Partial<Quote> = {}): Quote => ({
  product: { id: 'p1', name: 'Teclado mecánico', imageUrl: '/products/p1.svg', priceCents: 3_100_000, stock: 20 },
  quantity: 1,
  amounts: { productAmountCents: 3_100_000, baseFeeCents: 200_000, deliveryFeeCents: 1_000_000, totalCents: 4_300_000 },
  ...overrides,
})

export const makeTransaction = (
  status: TransactionStatus = 'APPROVED',
  overrides: Partial<TransactionView> = {},
): TransactionView => ({
  id: 'tx-1',
  reference: 'REF-0001',
  status,
  statusMessage: null,
  quantity: 1,
  amounts: { productCents: 3_100_000, baseFeeCents: 200_000, deliveryFeeCents: 1_000_000, totalCents: 4_300_000 },
  product: { id: 'p1', name: 'Teclado mecánico', imageUrl: '/products/p1.svg' },
  customer: { fullName: 'Ana Pérez', email: 'ana@correo.com' },
  delivery: { id: 'd1', status: 'AWAITING_PAYMENT', address: 'Calle 10 # 20-30', city: 'Medellín', region: 'Antioquia' },
  createdAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

export const makeCheckoutState = (overrides: Partial<CheckoutState> = {}): CheckoutState => ({
  ...initialCheckoutState,
  ...overrides,
})

/** UUID v4 válidos para los campos que el almacenamiento local valida como `uuid`. */
export const PRODUCT_UUID = '123e4567-e89b-42d3-a456-426614174000'
export const KEY_UUID = '223e4567-e89b-42d3-a456-426614174001'
export const TX_UUID = '323e4567-e89b-42d3-a456-426614174002'

export const customerFixture = { fullName: 'Ana Pérez', email: 'ana@correo.com', phone: '3001234567' }
export const deliveryFixture = { address: 'Calle 10 # 20-30', city: 'Medellín', region: 'Antioquia' }
export const cardFixture = { token: 'tok_test_1', brand: 'visa' as const, lastFour: '4242', tokenizedAt: Date.now() }

/** Estado listo para el paso `summary`. */
export const summaryState = (overrides: Partial<CheckoutState> = {}): CheckoutState =>
  makeCheckoutState({
    step: 'summary',
    selection: { productId: 'p1', quantity: 1 },
    customer: customerFixture,
    delivery: deliveryFixture,
    card: cardFixture,
    ...overrides,
  })

import { configureStore } from '@reduxjs/toolkit'
import { toast } from 'sonner'
import { api, ApiError } from '../../lib/api'
import { CARD_TOKEN_TTL_MS, type PersistedCheckout } from '../../lib/storage'
import {
  cardFixture,
  customerFixture,
  deliveryFixture,
  makeCheckoutState,
  makeQuote,
  makeTransaction,
  summaryState,
} from '../../test/fixtures'
import checkoutReducer, {
  checkoutReset,
  detailsEditRequested,
  detailsSubmitted,
  fetchQuote,
  idempotencyKeySet,
  initialCheckoutState,
  productSelected,
  refreshTransaction,
  stateFromPersisted,
  submitPayment,
  toPersisted,
  transactionCreated,
  type CheckoutState,
} from './checkoutSlice'

jest.mock('sonner', () => ({ toast: { error: jest.fn() }, Toaster: () => null }))
jest.mock('../../lib/api', () => ({
  ...jest.requireActual<typeof import('../../lib/api')>('../../lib/api'),
  api: {
    createTransaction: jest.fn(),
    payTransaction: jest.fn(),
    getQuote: jest.fn(),
    getTransaction: jest.fn(),
  },
}))

const mocked = {
  createTransaction: jest.mocked(api.createTransaction),
  payTransaction: jest.mocked(api.payTransaction),
  getQuote: jest.mocked(api.getQuote),
  getTransaction: jest.mocked(api.getTransaction),
}

const makeStore = (preloaded?: CheckoutState) =>
  configureStore({
    reducer: { checkout: checkoutReducer },
    preloadedState: preloaded ? { checkout: preloaded } : undefined,
  })

beforeEach(() => {
  jest.clearAllMocks()
  Object.defineProperty(globalThis, 'crypto', { value: { randomUUID: () => 'uuid-1' }, configurable: true })
})

describe('reducers', () => {
  it('productSelected conserva customer y delivery y resetea el resto', () => {
    const state = makeCheckoutState({
      step: 'result',
      customer: customerFixture,
      delivery: deliveryFixture,
      card: cardFixture,
      idempotencyKey: 'k',
      transactionId: 'tx-1',
      transaction: makeTransaction(),
    })
    const next = checkoutReducer(state, productSelected({ productId: 'p2', quantity: 3 }))
    expect(next).toEqual({
      ...initialCheckoutState,
      step: 'details',
      selection: { productId: 'p2', quantity: 3 },
      customer: customerFixture,
      delivery: deliveryFixture,
    })
  })

  it('detailsSubmitted pasa a summary y limpia clave, transacción y estados', () => {
    const state = makeCheckoutState({
      step: 'details',
      idempotencyKey: 'k',
      transactionId: 'tx-1',
      transaction: makeTransaction(),
      quote: { status: 'error', code: 'X' },
      payment: { status: 'error', code: 'Y' },
    })
    const next = checkoutReducer(
      state,
      detailsSubmitted({ customer: customerFixture, delivery: deliveryFixture, card: cardFixture }),
    )
    expect(next).toMatchObject({
      step: 'summary',
      customer: customerFixture,
      delivery: deliveryFixture,
      card: cardFixture,
      idempotencyKey: null,
      transactionId: null,
      transaction: null,
      quote: { status: 'idle' },
      payment: { status: 'idle' },
    })
  })

  it('detailsEditRequested vuelve a details', () => {
    expect(checkoutReducer(summaryState(), detailsEditRequested()).step).toBe('details')
  })

  it('idempotencyKeySet guarda la clave', () => {
    expect(checkoutReducer(initialCheckoutState, idempotencyKeySet('abc')).idempotencyKey).toBe('abc')
  })

  it('transactionCreated guarda id y transacción', () => {
    const tx = makeTransaction('PENDING')
    const next = checkoutReducer(initialCheckoutState, transactionCreated(tx))
    expect(next.transactionId).toBe(tx.id)
    expect(next.transaction).toEqual(tx)
  })

  it('checkoutReset devuelve el estado inicial', () => {
    expect(checkoutReducer(summaryState(), checkoutReset())).toEqual(initialCheckoutState)
  })
})

describe('persistencia', () => {
  it('toPersisted y stateFromPersisted hacen roundtrip', () => {
    const state = summaryState({ idempotencyKey: 'k', transactionId: 'tx-1' })
    const persisted = toPersisted(state)
    expect(persisted.version).toBe(1)
    expect(persisted).not.toHaveProperty('quote')
    const restored = stateFromPersisted(persisted)
    expect(restored).toMatchObject({
      step: 'summary',
      selection: state.selection,
      customer: state.customer,
      delivery: state.delivery,
      card: state.card,
      idempotencyKey: 'k',
      transactionId: 'tx-1',
      transaction: null,
      quote: { status: 'idle' },
      payment: { status: 'idle' },
    })
    expect(restored).not.toHaveProperty('version')
  })

  it('stateFromPersisted(null) devuelve el estado inicial', () => {
    expect(stateFromPersisted(null)).toEqual(initialCheckoutState)
  })

  it('stateFromPersisted acepta un PersistedCheckout mínimo', () => {
    const persisted: PersistedCheckout = { ...toPersisted(initialCheckoutState) }
    expect(stateFromPersisted(persisted).step).toBe('catalog')
  })
})

describe('fetchQuote', () => {
  const arg = { productId: 'p1', quantity: 2 }

  it('éxito guarda la cotización', async () => {
    const quote = makeQuote({ quantity: 2 })
    mocked.getQuote.mockResolvedValue(quote)
    const store = makeStore()
    await store.dispatch(fetchQuote(arg))
    expect(mocked.getQuote).toHaveBeenCalledWith('p1', 2, expect.any(AbortSignal))
    expect(store.getState().checkout.quote).toEqual({ status: 'success', data: quote })
  })

  it('pending pone loading', () => {
    mocked.getQuote.mockReturnValue(new Promise(() => undefined))
    const store = makeStore()
    void store.dispatch(fetchQuote(arg))
    expect(store.getState().checkout.quote).toEqual({ status: 'loading' })
  })

  it('error guarda el código y notifica', async () => {
    mocked.getQuote.mockRejectedValue(new ApiError(404, 'PRODUCT_NOT_FOUND'))
    const store = makeStore()
    await store.dispatch(fetchQuote(arg))
    expect(store.getState().checkout.quote).toEqual({ status: 'error', code: 'PRODUCT_NOT_FOUND' })
    expect(toast.error).toHaveBeenCalled()
  })

  it('abort no cambia el estado de error ni notifica', async () => {
    mocked.getQuote.mockRejectedValue(new DOMException('cancelado', 'AbortError'))
    const store = makeStore()
    await store.dispatch(fetchQuote(arg))
    expect(store.getState().checkout.quote.status).toBe('loading')
    expect(toast.error).not.toHaveBeenCalled()
  })
})

describe('submitPayment', () => {
  it('sin datos completos se rechaza con INCOMPLETE_CHECKOUT', async () => {
    const store = makeStore(makeCheckoutState({ step: 'summary' }))
    const result = await store.dispatch(submitPayment())
    expect(result.payload).toBe('INCOMPLETE_CHECKOUT')
    expect(store.getState().checkout.payment).toEqual({ status: 'error', code: 'INCOMPLETE_CHECKOUT' })
    expect(mocked.createTransaction).not.toHaveBeenCalled()
  })

  it('éxito: genera la clave, crea, paga y termina en result', async () => {
    const pending = makeTransaction('PENDING')
    const approved = makeTransaction('APPROVED')
    mocked.createTransaction.mockResolvedValue(pending)
    mocked.payTransaction.mockResolvedValue(approved)
    const store = makeStore(summaryState())

    await store.dispatch(submitPayment())

    expect(mocked.createTransaction).toHaveBeenCalledWith(
      {
        productId: 'p1',
        quantity: 1,
        customer: customerFixture,
        delivery: { ...deliveryFixture, phone: customerFixture.phone },
      },
      'uuid-1',
      expect.any(AbortSignal),
    )
    expect(mocked.payTransaction).toHaveBeenCalledWith(pending.id, cardFixture.token, 1, expect.any(AbortSignal))
    const state = store.getState().checkout
    expect(state.step).toBe('result')
    expect(state.transaction).toEqual(approved)
    expect(state.idempotencyKey).toBe('uuid-1')
    expect(state.payment).toEqual({ status: 'idle' })
  })

  it('reutiliza la idempotencyKey existente', async () => {
    mocked.createTransaction.mockResolvedValue(makeTransaction('PENDING'))
    mocked.payTransaction.mockResolvedValue(makeTransaction('APPROVED'))
    const store = makeStore(summaryState({ idempotencyKey: 'key-previa' }))
    await store.dispatch(submitPayment())
    expect(mocked.createTransaction).toHaveBeenCalledWith(expect.anything(), 'key-previa', expect.anything())
    expect(store.getState().checkout.idempotencyKey).toBe('key-previa')
  })

  it('PAYMENT_DATA_REJECTED vuelve a details y limpia tarjeta y clave', async () => {
    mocked.createTransaction.mockResolvedValue(makeTransaction('PENDING'))
    mocked.payTransaction.mockRejectedValue(new ApiError(422, 'PAYMENT_DATA_REJECTED'))
    const store = makeStore(summaryState())
    await store.dispatch(submitPayment())
    expect(store.getState().checkout).toMatchObject({
      step: 'details',
      card: null,
      idempotencyKey: null,
      transactionId: null,
      transaction: null,
      payment: { status: 'error', code: 'PAYMENT_DATA_REJECTED' },
    })
  })

  it.each(['OUT_OF_STOCK', 'PRODUCT_NOT_FOUND'])('%s regresa al estado inicial', async (code) => {
    mocked.createTransaction.mockRejectedValue(new ApiError(409, code))
    const store = makeStore(summaryState())
    await store.dispatch(submitPayment())
    expect(store.getState().checkout).toEqual(initialCheckoutState)
  })

  it('PAYMENT_PROVIDER_UNAVAILABLE con transacción creada pasa a result', async () => {
    mocked.createTransaction.mockResolvedValue(makeTransaction('PENDING'))
    mocked.payTransaction.mockRejectedValue(new ApiError(502, 'PAYMENT_PROVIDER_UNAVAILABLE'))
    const store = makeStore(summaryState())
    await store.dispatch(submitPayment())
    expect(store.getState().checkout.step).toBe('result')
    expect(store.getState().checkout.transactionId).toBe('tx-1')
  })

  it('PAYMENT_PROVIDER_UNAVAILABLE sin transacción creada se queda en summary', async () => {
    mocked.createTransaction.mockRejectedValue(new ApiError(502, 'PAYMENT_PROVIDER_UNAVAILABLE'))
    const store = makeStore(summaryState())
    await store.dispatch(submitPayment())
    expect(store.getState().checkout.step).toBe('summary')
  })

  it('otro error se queda en summary con payment error', async () => {
    mocked.createTransaction.mockRejectedValue(new ApiError(0, 'NETWORK_ERROR'))
    const store = makeStore(summaryState())
    await store.dispatch(submitPayment())
    expect(store.getState().checkout.step).toBe('summary')
    expect(store.getState().checkout.payment).toEqual({ status: 'error', code: 'NETWORK_ERROR' })
    expect(toast.error).toHaveBeenCalled()
  })

  it('ABORTED deja payment en idle sin notificar', async () => {
    mocked.createTransaction.mockRejectedValue(new DOMException('cancelado', 'AbortError'))
    const store = makeStore(summaryState())
    await store.dispatch(submitPayment())
    expect(store.getState().checkout.payment).toEqual({ status: 'idle' })
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('pending pone payment en processing', () => {
    mocked.createTransaction.mockReturnValue(new Promise(() => undefined))
    const store = makeStore(summaryState())
    void store.dispatch(submitPayment())
    expect(store.getState().checkout.payment).toEqual({ status: 'processing' })
  })
})

describe('refreshTransaction', () => {
  it('fulfilled actualiza la transacción', async () => {
    const approved = makeTransaction('APPROVED')
    mocked.getTransaction.mockResolvedValue(approved)
    const store = makeStore(makeCheckoutState({ step: 'result', transactionId: 'tx-1' }))
    await store.dispatch(refreshTransaction('tx-1'))
    expect(store.getState().checkout.transaction).toEqual(approved)
  })

  it('TRANSACTION_NOT_FOUND vuelve al estado inicial', async () => {
    mocked.getTransaction.mockRejectedValue(new ApiError(404, 'TRANSACTION_NOT_FOUND'))
    const store = makeStore(makeCheckoutState({ step: 'result', transactionId: 'tx-1' }))
    await store.dispatch(refreshTransaction('tx-1'))
    expect(store.getState().checkout).toEqual(initialCheckoutState)
  })

  it('VALIDATION_ERROR (id inválido) también vuelve al estado inicial', async () => {
    mocked.getTransaction.mockRejectedValue(new ApiError(400, 'VALIDATION_ERROR'))
    const store = makeStore(makeCheckoutState({ step: 'result', transactionId: 'tx-1' }))
    await store.dispatch(refreshTransaction('tx-1'))
    expect(store.getState().checkout).toEqual(initialCheckoutState)
  })

  it('otro código guarda resultError sin cambiar de paso, y un éxito posterior lo limpia', async () => {
    mocked.getTransaction.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR'))
    const store = makeStore(makeCheckoutState({ step: 'result', transactionId: 'tx-1' }))
    await store.dispatch(refreshTransaction('tx-1'))
    expect(store.getState().checkout).toMatchObject({
      step: 'result',
      transactionId: 'tx-1',
      resultError: 'NETWORK_ERROR',
    })

    mocked.getTransaction.mockResolvedValueOnce(makeTransaction('APPROVED'))
    await store.dispatch(refreshTransaction('tx-1'))
    expect(store.getState().checkout.resultError).toBeNull()
  })

  it('ignora la respuesta de otra transacción', async () => {
    mocked.getTransaction.mockResolvedValue(makeTransaction('APPROVED', { id: 'tx-otra' }))
    const preloaded = makeCheckoutState({ step: 'result', transactionId: 'tx-1' })
    const store = makeStore(preloaded)
    await store.dispatch(refreshTransaction('tx-1'))
    expect(store.getState().checkout.transaction).toBeNull()
  })

  it('un PENDING tardío no pisa un resultado definitivo', async () => {
    const approved = makeTransaction('APPROVED')
    mocked.getTransaction.mockResolvedValue(makeTransaction('PENDING'))
    const store = makeStore(
      makeCheckoutState({ step: 'result', transactionId: 'tx-1', transaction: approved }),
    )
    await store.dispatch(refreshTransaction('tx-1'))
    expect(store.getState().checkout.transaction).toEqual(approved)
  })
})

describe('submitPayment (casos de seguridad)', () => {
  it('un token vencido se rechaza con CARD_EXPIRED sin tocar la API y pide otra tarjeta', async () => {
    const store = makeStore(
      summaryState({ card: { ...cardFixture, tokenizedAt: Date.now() - CARD_TOKEN_TTL_MS - 1000 } }),
    )
    await store.dispatch(submitPayment())
    expect(mocked.createTransaction).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalled()
    expect(store.getState().checkout).toMatchObject({
      step: 'details',
      card: null,
      idempotencyKey: null,
      payment: { status: 'error', code: 'CARD_EXPIRED' },
    })
  })

  it('ignora un segundo envío mientras hay un pago en curso', async () => {
    mocked.createTransaction.mockReturnValue(new Promise(() => undefined))
    const store = makeStore(summaryState())
    void store.dispatch(submitPayment())
    const second = await store.dispatch(submitPayment())
    // `condition` solo existe en la rama rechazada por `condition`; el tipo de la fulfilled no lo declara.
    expect((second.meta as { condition?: boolean }).condition).toBe(true)
    expect(mocked.createTransaction).toHaveBeenCalledTimes(1)
    expect(store.getState().checkout.payment).toEqual({ status: 'processing' })
  })

  it('un error incierto con la transacción creada pasa a result para conciliarla', async () => {
    mocked.createTransaction.mockResolvedValue(makeTransaction('PENDING'))
    mocked.payTransaction.mockRejectedValue(new ApiError(0, 'NETWORK_ERROR'))
    const store = makeStore(summaryState())
    await store.dispatch(submitPayment())
    expect(store.getState().checkout.step).toBe('result')
    expect(store.getState().checkout.transactionId).toBe('tx-1')
  })

  it('un error incierto tras crear la transacción NO muestra toast (la pantalla de resultado lo explica)', async () => {
    mocked.createTransaction.mockResolvedValue(makeTransaction('PENDING'))
    mocked.payTransaction.mockRejectedValue(new ApiError(0, 'NETWORK_ERROR'))
    const store = makeStore(summaryState())
    await store.dispatch(submitPayment())
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('un error definitivo tras crear la transacción SÍ muestra toast', async () => {
    mocked.createTransaction.mockResolvedValue(makeTransaction('PENDING'))
    mocked.payTransaction.mockRejectedValue(new ApiError(422, 'PAYMENT_DATA_REJECTED'))
    const store = makeStore(summaryState())
    await store.dispatch(submitPayment())
    expect(toast.error).toHaveBeenCalledTimes(1)
  })

  it('un error al crear la transacción SÍ muestra toast', async () => {
    mocked.createTransaction.mockRejectedValue(new ApiError(502, 'PAYMENT_PROVIDER_UNAVAILABLE'))
    const store = makeStore(summaryState())
    await store.dispatch(submitPayment())
    expect(toast.error).toHaveBeenCalledTimes(1)
  })

  it('un error definitivo con la transacción creada no cambia de paso', async () => {
    mocked.createTransaction.mockResolvedValue(makeTransaction('PENDING'))
    mocked.payTransaction.mockRejectedValue(new ApiError(422, 'VALIDATION_ERROR'))
    const store = makeStore(summaryState())
    await store.dispatch(submitPayment())
    expect(store.getState().checkout.step).toBe('summary')
    expect(store.getState().checkout.payment).toEqual({ status: 'error', code: 'VALIDATION_ERROR' })
  })

  it('detailsEditRequested no hace nada si ya existe una transacción', () => {
    const state = summaryState({ transactionId: 'tx-1' })
    expect(checkoutReducer(state, detailsEditRequested()).step).toBe('summary')
  })
})

describe('refreshTransaction (abort)', () => {

  it('un abort no cambia el estado', async () => {
    mocked.getTransaction.mockRejectedValue(new DOMException('cancelado', 'AbortError'))
    const preloaded = makeCheckoutState({ step: 'result', transactionId: 'tx-1' })
    const store = makeStore(preloaded)
    const result = await store.dispatch(refreshTransaction('tx-1'))
    expect(result.payload).toBe('ABORTED')
    expect(store.getState().checkout).toEqual(preloaded)
  })
})

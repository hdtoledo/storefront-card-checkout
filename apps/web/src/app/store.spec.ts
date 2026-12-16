import {
  cardFixture,
  customerFixture,
  deliveryFixture,
  KEY_UUID,
  PRODUCT_UUID,
  summaryState,
} from '../test/fixtures'
import {
  detailsEditRequested,
  checkoutReset,
  productSelected,
} from '../features/checkout/checkoutSlice'
import { savePersisted, type PersistedCheckout } from '../lib/storage'
import { createAppStore, createPersistedStore, persistCheckout } from './store'

const KEY = 'checkout:v1'

afterEach(() => jest.restoreAllMocks())

describe('createAppStore', () => {
  it('arranca con el estado inicial', () => {
    const state = createAppStore().getState()
    expect(state.checkout.step).toBe('catalog')
    expect(state.catalog).toEqual({ status: 'idle', products: [] })
  })

  it('acepta un estado de checkout precargado', () => {
    const store = createAppStore(summaryState())
    expect(store.getState().checkout.step).toBe('summary')
  })
})

describe('persistCheckout', () => {
  it('guarda al cambiar el estado, sin número ni cvc', () => {
    const store = createAppStore()
    persistCheckout(store)
    store.dispatch(productSelected({ productId: 'p1', quantity: 2 }))
    const raw = window.localStorage.getItem(KEY) ?? ''
    expect(JSON.parse(raw)).toMatchObject({ step: 'details', selection: { productId: 'p1', quantity: 2 } })
    expect(raw).not.toMatch(/"number"|"cvc"/)
  })

  it('borra el almacenamiento cuando el paso vuelve a catalog', () => {
    const store = createAppStore(summaryState())
    persistCheckout(store)
    store.dispatch(detailsEditRequested())
    expect(window.localStorage.getItem(KEY)).not.toBeNull()
    store.dispatch(checkoutReset())
    expect(window.localStorage.getItem(KEY)).toBeNull()
  })

  it('no escribe si el slice de checkout no cambió', () => {
    const setItem = jest.spyOn(Storage.prototype, 'setItem')
    const store = createAppStore()
    persistCheckout(store)
    // Una acción ajena al slice de checkout no debe disparar escritura.
    store.dispatch({ type: 'otra/accion' })
    expect(setItem).not.toHaveBeenCalled()
  })

  it('devuelve una función para cancelar la suscripción', () => {
    const store = createAppStore()
    const unsubscribe = persistCheckout(store)
    unsubscribe()
    store.dispatch(productSelected({ productId: 'p1', quantity: 1 }))
    expect(window.localStorage.getItem(KEY)).toBeNull()
  })
})

describe('createPersistedStore', () => {
  it('rehidrata desde localStorage', () => {
    const persisted: PersistedCheckout = {
      version: 1,
      step: 'summary',
      selection: { productId: PRODUCT_UUID, quantity: 1 },
      customer: customerFixture,
      delivery: deliveryFixture,
      card: { ...cardFixture, tokenizedAt: Date.now() },
      idempotencyKey: KEY_UUID,
      transactionId: null,
    }
    savePersisted(persisted)
    const state = createPersistedStore().getState().checkout
    expect(state.step).toBe('summary')
    expect(state.idempotencyKey).toBe(KEY_UUID)
    expect(state.card?.lastFour).toBe('4242')
  })

  it('sin datos guardados arranca en catalog', () => {
    expect(createPersistedStore().getState().checkout.step).toBe('catalog')
  })
})

import { KEY_UUID, PRODUCT_UUID, TX_UUID } from '../test/fixtures'
import {
  CARD_TOKEN_TTL_MS,
  PROGRESS_TTL_MS,
  clearPersisted,
  loadPersisted,
  savePersisted,
  type PersistedCheckout,
} from './storage'

const KEY = 'checkout:v1'
const SAVED_AT = 5_000_000

const base: PersistedCheckout = {
  version: 1,
  step: 'summary',
  selection: { productId: PRODUCT_UUID, quantity: 2 },
  customer: { fullName: 'Ana Pérez', email: 'ana@correo.com', phone: '3001234567' },
  delivery: { address: 'Calle 10 # 20-30', city: 'Medellín', region: 'Antioquia' },
  card: { token: 'tok_test_1', brand: 'visa', lastFour: '4242', tokenizedAt: SAVED_AT },
  idempotencyKey: KEY_UUID,
  transactionId: null,
}

const NOW = SAVED_AT + 1000

/** Guarda `state` con la marca de tiempo fija usada por todas las pruebas. */
const save = (state: PersistedCheckout) => savePersisted(state, SAVED_AT)

afterEach(() => jest.restoreAllMocks())

describe('storage', () => {
  it('guarda y recupera el mismo estado (sin exponer savedAt)', () => {
    save(base)
    const loaded = loadPersisted(NOW)
    expect(loaded).toEqual(base)
    expect(loaded).not.toHaveProperty('savedAt')
  })

  it('sin datos devuelve null', () => {
    expect(loadPersisted(NOW)).toBeNull()
  })

  it('JSON inválido devuelve null', () => {
    window.localStorage.setItem(KEY, '{no es json')
    expect(loadPersisted(NOW)).toBeNull()
  })

  it('datos con forma inválida o versión distinta devuelven null', () => {
    const valid = { ...base, savedAt: SAVED_AT }
    window.localStorage.setItem(KEY, JSON.stringify({ ...valid, version: 2 }))
    expect(loadPersisted(NOW)).toBeNull()
    window.localStorage.setItem(KEY, JSON.stringify({ ...valid, step: 'otro' }))
    expect(loadPersisted(NOW)).toBeNull()
  })

  it('un registro sin savedAt se descarta', () => {
    window.localStorage.setItem(KEY, JSON.stringify(base))
    expect(loadPersisted(NOW)).toBeNull()
  })

  it('ids que no son UUID o cantidades fuera de rango se descartan', () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ ...base, savedAt: SAVED_AT, selection: { productId: 'p1', quantity: 1 } }),
    )
    expect(loadPersisted(NOW)).toBeNull()
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ ...base, savedAt: SAVED_AT, selection: { productId: PRODUCT_UUID, quantity: 11 } }),
    )
    expect(loadPersisted(NOW)).toBeNull()
    window.localStorage.setItem(KEY, JSON.stringify({ ...base, savedAt: SAVED_AT, transactionId: 'tx-1' }))
    expect(loadPersisted(NOW)).toBeNull()
  })

  it('un progreso más viejo que el plazo se descarta y se borra del almacenamiento', () => {
    save(base)
    expect(loadPersisted(SAVED_AT + PROGRESS_TTL_MS + 1)).toBeNull()
    expect(window.localStorage.getItem(KEY)).toBeNull()
  })

  it('el progreso justo en el límite del plazo aún se conserva', () => {
    save({ ...base, card: null, step: 'details' })
    expect(loadPersisted(SAVED_AT + PROGRESS_TTL_MS)?.step).toBe('details')
  })

  it('descarta el token vencido y retrocede de summary a details', () => {
    save(base)
    const loaded = loadPersisted(base.card!.tokenizedAt + CARD_TOKEN_TTL_MS + 1)
    expect(loaded?.card).toBeNull()
    expect(loaded?.step).toBe('details')
  })

  it('conserva el token justo en el límite del plazo', () => {
    save(base)
    const loaded = loadPersisted(base.card!.tokenizedAt + CARD_TOKEN_TTL_MS)
    expect(loaded?.card).not.toBeNull()
    expect(loaded?.step).toBe('summary')
  })

  it('summary sin comprador o entrega retrocede a details', () => {
    save({ ...base, customer: null })
    expect(loadPersisted(NOW)?.step).toBe('details')
  })

  it('summary sin selección vuelve a catalog', () => {
    save({ ...base, selection: null })
    expect(loadPersisted(NOW)?.step).toBe('catalog')
  })

  it('result sin transactionId vuelve a catalog', () => {
    save({ ...base, step: 'result', transactionId: null })
    expect(loadPersisted(NOW)?.step).toBe('catalog')
  })

  it('con transactionId siempre va a result, sea cual sea el paso guardado', () => {
    save({ ...base, step: 'result', transactionId: TX_UUID })
    expect(loadPersisted(NOW)?.step).toBe('result')
    save({ ...base, step: 'summary', transactionId: TX_UUID })
    expect(loadPersisted(NOW)?.step).toBe('result')
    save({ ...base, step: 'details', transactionId: TX_UUID })
    expect(loadPersisted(NOW)?.step).toBe('result')
  })

  it('details sin selección vuelve a catalog; con selección se conserva', () => {
    save({ ...base, step: 'details', selection: null })
    expect(loadPersisted(NOW)?.step).toBe('catalog')
    save({ ...base, step: 'details' })
    expect(loadPersisted(NOW)?.step).toBe('details')
  })

  it('el paso catalog se conserva como catalog', () => {
    save({ ...base, step: 'catalog' })
    expect(loadPersisted(NOW)?.step).toBe('catalog')
  })

  it('usa la hora actual por defecto al guardar y al leer', () => {
    savePersisted({ ...base, card: { ...base.card!, tokenizedAt: Date.now() } })
    expect(loadPersisted()?.step).toBe('summary')
  })

  it('clearPersisted borra el almacenamiento', () => {
    save(base)
    clearPersisted()
    expect(window.localStorage.getItem(KEY)).toBeNull()
  })

  it('un localStorage que lanza no rompe ninguna operación', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('lleno')
    })
    jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    expect(loadPersisted(NOW)).toBeNull()
    expect(() => save(base)).not.toThrow()
    expect(() => clearPersisted()).not.toThrow()
  })

  it('un progreso vencido con removeItem bloqueado igual devuelve null', () => {
    save(base)
    jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    expect(loadPersisted(SAVED_AT + PROGRESS_TTL_MS + 1)).toBeNull()
  })

  it('nunca guarda número completo ni cvc', () => {
    save(base)
    const raw = window.localStorage.getItem(KEY) ?? ''
    expect(raw).not.toMatch(/"number"|"cvc"/)
    expect(Object.keys(JSON.parse(raw) as object)).not.toContain('number')
  })
})

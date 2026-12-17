import { configureStore } from '@reduxjs/toolkit'
import { toast } from 'sonner'
import { api, ApiError } from '../../lib/api'
import { messageFor } from '../../lib/errors'
import { makeProduct } from '../../test/fixtures'
import catalogReducer, { fetchProducts } from './catalogSlice'

jest.mock('sonner', () => ({ toast: { error: jest.fn() }, Toaster: () => null }))
jest.mock('../../lib/api', () => ({
  ...jest.requireActual<typeof import('../../lib/api')>('../../lib/api'),
  api: { listProducts: jest.fn() },
}))

const listProducts = jest.mocked(api.listProducts)
const makeStore = () => configureStore({ reducer: { catalog: catalogReducer } })

beforeEach(() => jest.clearAllMocks())

describe('catalogSlice', () => {
  it('estado inicial idle sin productos', () => {
    expect(makeStore().getState().catalog).toEqual({ status: 'idle', products: [] })
  })

  it('fulfilled guarda los productos con status success', async () => {
    const products = [makeProduct()]
    listProducts.mockResolvedValue(products)
    const store = makeStore()
    await store.dispatch(fetchProducts())
    expect(store.getState().catalog).toEqual({ status: 'success', products })
  })

  it('pending pasa a loading conservando los productos previos', async () => {
    const products = [makeProduct()]
    listProducts.mockResolvedValueOnce(products)
    const store = makeStore()
    await store.dispatch(fetchProducts())

    let resolve: (value: ReturnType<typeof makeProduct>[]) => void = () => undefined
    listProducts.mockReturnValueOnce(new Promise((r) => (resolve = r)))
    const pending = store.dispatch(fetchProducts())
    expect(store.getState().catalog).toEqual({ status: 'loading', products })
    resolve(products)
    await pending
  })

  it('rejected con ApiError deja status error con el código y notifica', async () => {
    listProducts.mockRejectedValue(new ApiError(500, 'GATEWAY_UNAVAILABLE'))
    const store = makeStore()
    await store.dispatch(fetchProducts())
    expect(store.getState().catalog).toEqual({ status: 'error', products: [], code: 'GATEWAY_UNAVAILABLE' })
    expect(toast.error).toHaveBeenCalledWith(messageFor('GATEWAY_UNAVAILABLE'))
  })

  it('un error desconocido se registra como UNKNOWN_ERROR', async () => {
    listProducts.mockRejectedValue(new Error('boom'))
    const store = makeStore()
    await store.dispatch(fetchProducts())
    expect(store.getState().catalog).toMatchObject({ status: 'error', code: 'UNKNOWN_ERROR' })
  })

  it('una cancelación conserva el estado anterior sin error ni toast', async () => {
    const products = [makeProduct()]
    listProducts.mockResolvedValueOnce(products)
    const store = makeStore()
    await store.dispatch(fetchProducts())

    listProducts.mockRejectedValueOnce(new DOMException('cancelado', 'AbortError'))
    await store.dispatch(fetchProducts())
    // El estado tras abortar es el que dejó `pending`: sin error y con los productos.
    expect(store.getState().catalog.status).toBe('loading')
    expect(store.getState().catalog.products).toEqual(products)
    expect(toast.error).not.toHaveBeenCalled()
  })
})

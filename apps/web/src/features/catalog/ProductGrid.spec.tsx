import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { api } from '../../lib/api'
import { messageFor } from '../../lib/errors'
import { makeProduct } from '../../test/fixtures'
import { renderWithStore } from '../../test/render'
import { fetchProducts } from './catalogSlice'
import { ProductGrid } from './ProductGrid'

jest.mock('sonner', () => ({ toast: { error: jest.fn() }, Toaster: () => null }))
jest.mock('../../lib/api', () => ({
  ...jest.requireActual<typeof import('../../lib/api')>('../../lib/api'),
  api: { listProducts: jest.fn() },
}))

const listProducts = jest.mocked(api.listProducts)
const products = [makeProduct(), makeProduct({ id: 'p2', name: 'Ratón inalámbrico' })]

beforeEach(() => jest.clearAllMocks())

describe('ProductGrid', () => {
  it('sin productos en idle muestra 6 skeletons con aria-busy', () => {
    const { container } = renderWithStore(<ProductGrid />)
    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument()
    expect(container.querySelectorAll('article')).toHaveLength(0)
    expect(container.querySelectorAll('[aria-busy="true"] > [aria-hidden="true"]')).toHaveLength(6)
    expect(screen.getByText('Cargando productos')).toBeInTheDocument()
  })

  it('sin productos en loading también muestra skeletons', () => {
    const { store, container } = renderWithStore(<ProductGrid />)
    act(() => {
      store.dispatch(fetchProducts.pending('r1'))
    })
    expect(container.querySelectorAll('[aria-busy="true"] > [aria-hidden="true"]')).toHaveLength(6)
  })

  it('error sin productos muestra alerta y Reintentar vuelve a pedir el catálogo', async () => {
    listProducts.mockResolvedValue(products)
    const { store } = renderWithStore(<ProductGrid />)
    act(() => {
      store.dispatch(fetchProducts.rejected(null, 'r1', undefined, 'NETWORK_ERROR'))
    })
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent(messageFor('NETWORK_ERROR'))

    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(listProducts).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Ratón inalámbrico')).toBeInTheDocument()
  })

  it('éxito sin productos muestra el estado vacío', () => {
    const { store } = renderWithStore(<ProductGrid />)
    act(() => {
      store.dispatch(fetchProducts.fulfilled([], 'r1'))
    })
    expect(screen.getByRole('heading', { name: 'Aún no hay productos' })).toBeInTheDocument()
  })

  it('éxito con productos muestra las tarjetas', () => {
    const { store } = renderWithStore(<ProductGrid />)
    act(() => {
      store.dispatch(fetchProducts.fulfilled(products, 'r1'))
    })
    expect(screen.getAllByRole('article')).toHaveLength(2)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('loading con productos mantiene las tarjetas y muestra la barra de progreso', () => {
    const { store, container } = renderWithStore(<ProductGrid />)
    act(() => {
      store.dispatch(fetchProducts.fulfilled(products, 'r1'))
      store.dispatch(fetchProducts.pending('r2'))
    })
    expect(screen.getAllByRole('article')).toHaveLength(2)
    expect(container.querySelector('.animate-\\[progress_1s_ease-in-out_infinite\\]')).toBeInTheDocument()
  })

  it('error con productos previos conserva las tarjetas, avisa y permite reintentar', async () => {
    listProducts.mockResolvedValue(products)
    const { store } = renderWithStore(<ProductGrid />)
    act(() => {
      store.dispatch(fetchProducts.fulfilled(products, 'r1'))
      store.dispatch(fetchProducts.rejected(null, 'r2', undefined, 'NETWORK_ERROR'))
    })
    expect(screen.getAllByRole('article')).toHaveLength(2)
    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos actualizar el inventario')

    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(listProducts).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })

  it('Pagar con tarjeta despacha productSelected', async () => {
    const { store } = renderWithStore(<ProductGrid />)
    act(() => {
      store.dispatch(fetchProducts.fulfilled(products, 'r1'))
    })
    const card = screen.getAllByRole('article')[1] as HTMLElement
    await userEvent.click(within(card).getByRole('button', { name: 'Sumar una unidad' }))
    await userEvent.click(within(card).getByRole('button', { name: 'Pagar con tarjeta Ratón inalámbrico' }))
    expect(store.getState().checkout).toMatchObject({
      step: 'details',
      selection: { productId: 'p2', quantity: 2 },
    })
  })
})

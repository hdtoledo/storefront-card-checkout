import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import App from './App'
import { createAppStore } from './app/store'
import type { CheckoutState } from './features/checkout/checkoutSlice'
import { api } from './lib/api'
import { makeCheckoutState, makeProduct, makeQuote, makeTransaction, summaryState } from './test/fixtures'

jest.mock('sonner', () => ({ toast: { error: jest.fn() }, Toaster: () => null }))
jest.mock('./lib/api', () => ({
  ...jest.requireActual<typeof import('./lib/api')>('./lib/api'),
  api: {
    listProducts: jest.fn(),
    getQuote: jest.fn(),
    getTransaction: jest.fn(),
    createTransaction: jest.fn(),
    payTransaction: jest.fn(),
  },
}))

const mocked = {
  listProducts: jest.mocked(api.listProducts),
  getQuote: jest.mocked(api.getQuote),
  getTransaction: jest.mocked(api.getTransaction),
}

function renderApp(checkout?: CheckoutState) {
  const store = createAppStore(checkout)
  render(
    <Provider store={store}>
      <App />
    </Provider>,
  )
  return store
}

beforeEach(() => {
  jest.resetAllMocks()
  mocked.listProducts.mockResolvedValue([makeProduct(), makeProduct({ id: 'p2', name: 'Ratón inalámbrico' })])
  mocked.getQuote.mockResolvedValue(makeQuote())
  mocked.getTransaction.mockResolvedValue(makeTransaction('APPROVED'))
})

describe('App', () => {
  it('en catalog pide los productos y muestra el grid', async () => {
    renderApp()
    expect(await screen.findByText('Ratón inalámbrico')).toBeInTheDocument()
    expect(mocked.listProducts).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('heading', { name: 'Periféricos para tu escritorio' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getAllByRole('listitem')[0]).toHaveAttribute('aria-current', 'step')
  })

  it('en details muestra el modal de pago y carga el catálogo de fondo', async () => {
    renderApp(makeCheckoutState({ step: 'details', selection: { productId: 'p1', quantity: 1 } }))
    expect(screen.getByRole('dialog', { name: 'Pago con tarjeta' })).toBeInTheDocument()
    // El fondo queda inerte mientras hay una capa modal abierta.
    expect(screen.getByRole('main', { hidden: true })).toHaveAttribute('inert')
    await waitFor(() => expect(mocked.listProducts).toHaveBeenCalledTimes(1))
  })

  it('en summary muestra la hoja de resumen', async () => {
    renderApp(summaryState())
    expect(screen.getByRole('dialog', { name: 'Resumen del pago' })).toBeInTheDocument()
    expect(await screen.findByText('Total')).toBeInTheDocument()
    expect(mocked.listProducts).toHaveBeenCalledTimes(1)
  })

  it('en result muestra el resultado y no pide el catálogo', () => {
    renderApp(makeCheckoutState({ step: 'result', transactionId: 'tx-1', transaction: makeTransaction('APPROVED') }))
    expect(screen.getByRole('heading', { name: '¡Pago aprobado!' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Periféricos para tu escritorio' })).not.toBeInTheDocument()
    expect(mocked.listProducts).not.toHaveBeenCalled()
  })

  it('al elegir un producto abre el modal de pago', async () => {
    const store = renderApp()
    await screen.findByText('Ratón inalámbrico')
    const buttons = screen.getAllByRole('button', { name: /^Pagar con tarjeta / })
    await userEvent.click(buttons[0] as HTMLElement)
    await waitFor(() => expect(store.getState().checkout.step).toBe('details'))
    expect(await screen.findByRole('dialog', { name: 'Pago con tarjeta' })).toBeInTheDocument()
  })
})

import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { api, ApiError } from '../../lib/api'
import { formatCop } from '../../lib/money'
import { makeQuote, makeTransaction, summaryState } from '../../test/fixtures'
import { renderWithStore } from '../../test/render'
import { SummarySheet } from './SummarySheet'

jest.mock('sonner', () => ({ toast: { error: jest.fn() }, Toaster: () => null }))
jest.mock('../../lib/api', () => ({
  ...jest.requireActual<typeof import('../../lib/api')>('../../lib/api'),
  api: {
    getQuote: jest.fn(),
    createTransaction: jest.fn(),
    payTransaction: jest.fn(),
  },
}))

const mocked = {
  getQuote: jest.mocked(api.getQuote),
  createTransaction: jest.mocked(api.createTransaction),
  payTransaction: jest.mocked(api.payTransaction),
}

const norm = (text: string) => text.replace(/\s+/g, ' ')

beforeEach(() => {
  jest.resetAllMocks()
  mocked.getQuote.mockResolvedValue(makeQuote())
  Object.defineProperty(globalThis, 'crypto', { value: { randomUUID: () => 'uuid-1' }, configurable: true })
})

describe('SummarySheet', () => {
  it('pide la cotización al montar y la cancela al desmontar', async () => {
    const { unmount } = renderWithStore(<SummarySheet />, summaryState())
    await waitFor(() => expect(mocked.getQuote).toHaveBeenCalledTimes(1))
    const [productId, quantity, signal] = mocked.getQuote.mock.calls[0] as [string, number, AbortSignal]
    expect([productId, quantity]).toEqual(['p1', 1])
    expect(signal.aborted).toBe(false)
    unmount()
    expect(signal.aborted).toBe(true)
  })

  it('sin selección no pide cotización', () => {
    renderWithStore(<SummarySheet />, summaryState({ selection: null }))
    expect(mocked.getQuote).not.toHaveBeenCalled()
  })

  it('mientras carga muestra el skeleton y el botón Pagar deshabilitado', () => {
    mocked.getQuote.mockReturnValue(new Promise(() => undefined))
    renderWithStore(<SummarySheet />, summaryState())
    expect(screen.getByText('Calculando el resumen')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pagar' })).toBeDisabled()
  })

  it('con error muestra alerta y Reintentar vuelve a pedir la cotización', async () => {
    const user = userEvent.setup()
    mocked.getQuote.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR'))
    renderWithStore(<SummarySheet />, summaryState())
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No pudimos conectar con el servidor')

    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(mocked.getQuote).toHaveBeenCalledTimes(2)
    expect(await screen.findByText('Total')).toBeInTheDocument()
  })

  it('Reintentar sin selección no hace nada', async () => {
    const user = userEvent.setup()
    renderWithStore(
      <SummarySheet />,
      summaryState({ selection: null, quote: { status: 'error', code: 'NETWORK_ERROR' } }),
    )
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(mocked.getQuote).not.toHaveBeenCalled()
  })

  it('con éxito muestra las líneas, el total, la tarjeta y la entrega', async () => {
    renderWithStore(<SummarySheet />, summaryState())
    const total = await screen.findByRole('button', {
      name: (name) => norm(name) === norm(`Pagar ${formatCop(4_300_000)}`),
    })
    expect(total).toBeEnabled()
    for (const label of ['Producto', 'Tarifa de servicio', 'Envío', 'Total']) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
    expect(screen.getByText(norm(formatCop(3_100_000)))).toBeInTheDocument()
    expect(screen.getByText(norm(formatCop(200_000)))).toBeInTheDocument()
    expect(screen.getByText(norm(formatCop(1_000_000)))).toBeInTheDocument()
    expect(screen.getByText('Teclado mecánico')).toBeInTheDocument()
    expect(screen.getByText('Tarjeta terminada en 4242')).toBeInTheDocument()
    expect(screen.getByText('Ana Pérez')).toBeInTheDocument()
    expect(screen.getByText(/Calle 10 # 20-30, Medellín, Antioquia/)).toBeInTheDocument()
  })

  it('Pagar despacha submitPayment y termina en result', async () => {
    const user = userEvent.setup()
    mocked.createTransaction.mockResolvedValue(makeTransaction('PENDING'))
    mocked.payTransaction.mockResolvedValue(makeTransaction('APPROVED'))
    const { store } = renderWithStore(<SummarySheet />, summaryState())
    await user.click(await screen.findByRole('button', { name: /^Pagar \$/ }))
    await waitFor(() => expect(store.getState().checkout.step).toBe('result'))
    expect(mocked.createTransaction).toHaveBeenCalledTimes(1)
    expect(mocked.payTransaction).toHaveBeenCalledWith('tx-1', 'tok_test_1', 1, expect.any(AbortSignal))
  })

  it('mientras procesa muestra loading, no permite cerrar ni editar', async () => {
    const user = userEvent.setup()
    mocked.createTransaction.mockReturnValue(new Promise(() => undefined))
    const { store } = renderWithStore(<SummarySheet />, summaryState())
    await user.click(await screen.findByRole('button', { name: /^Pagar \$/ }))

    const processing = await screen.findByRole('button', { name: 'Procesando pago…' })
    expect(processing).toBeDisabled()
    expect(processing).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByRole('button', { name: 'Cerrar' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Editar tarjeta o entrega' })).toBeDisabled()

    await user.keyboard('{Escape}')
    expect(store.getState().checkout.step).toBe('summary')
  })

  it('Editar tarjeta o entrega despacha detailsEditRequested', async () => {
    const user = userEvent.setup()
    const { store } = renderWithStore(<SummarySheet />, summaryState())
    await user.click(screen.getByRole('button', { name: 'Editar tarjeta o entrega' }))
    expect(store.getState().checkout.step).toBe('details')
  })

  it('cerrar despacha checkoutReset', async () => {
    const user = userEvent.setup()
    const { store } = renderWithStore(<SummarySheet />, summaryState())
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(store.getState().checkout.step).toBe('catalog')
  })

  it('sin tarjeta ni entrega no muestra esas secciones', () => {
    renderWithStore(<SummarySheet />, summaryState({ card: null, customer: null, delivery: null }))
    expect(screen.queryByLabelText('Método de pago')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Entrega')).not.toBeInTheDocument()
  })
})

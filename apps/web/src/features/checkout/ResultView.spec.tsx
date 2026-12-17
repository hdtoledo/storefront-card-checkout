import { act, fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { api, ApiError } from '../../lib/api'
import type { TransactionStatus } from '../../lib/schemas'
import { makeCheckoutState, makeTransaction } from '../../test/fixtures'
import { renderWithStore } from '../../test/render'
import { ResultView } from './ResultView'

jest.mock('sonner', () => ({ toast: { error: jest.fn() }, Toaster: () => null }))
jest.mock('../../lib/api', () => ({
  ...jest.requireActual<typeof import('../../lib/api')>('../../lib/api'),
  api: { getTransaction: jest.fn() },
}))

const getTransaction = jest.mocked(api.getTransaction)

const resultState = (status: TransactionStatus | null) =>
  makeCheckoutState({
    step: 'result',
    transactionId: 'tx-1',
    transaction: status ? makeTransaction(status) : null,
  })

const advance = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms))

beforeEach(() => {
  jest.resetAllMocks()
  jest.useFakeTimers()
})

afterEach(() => jest.useRealTimers())

describe('ResultView', () => {
  it.each([
    ['APPROVED', '¡Pago aprobado!'],
    ['DECLINED', 'Pago rechazado'],
    ['ERROR', 'No pudimos completar el pago'],
    ['PENDING', 'Confirmando tu pago…'],
  ] as const)('estado %s muestra su título', (status, title) => {
    getTransaction.mockReturnValue(new Promise(() => undefined))
    renderWithStore(<ResultView />, resultState(status))
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument()
    expect(screen.getByText('REF-0001')).toBeInTheDocument()
    expect(screen.getByText('1 × Teclado mecánico')).toBeInTheDocument()
  })

  it('APPROVED menciona producto y ciudad, y el título recibe el foco', () => {
    renderWithStore(<ResultView />, resultState('APPROVED'))
    expect(screen.getByRole('status')).toHaveTextContent(/Teclado mecánico va en camino a Medellín/)
    expect(screen.getByRole('heading', { name: '¡Pago aprobado!' })).toHaveFocus()
  })

  it('sin transacción muestra el skeleton y consulta el estado real', async () => {
    getTransaction.mockResolvedValue(makeTransaction('APPROVED'))
    renderWithStore(<ResultView />, resultState(null))
    expect(screen.getByRole('heading', { name: 'Consultando el resultado de tu pago' })).toBeInTheDocument()
    expect(getTransaction).toHaveBeenCalledWith('tx-1', expect.any(AbortSignal))
    await advance(0)
    expect(await screen.findByRole('heading', { name: '¡Pago aprobado!' })).toBeInTheDocument()
  })

  it('sin transactionId ni transacción no consulta nada', () => {
    renderWithStore(<ResultView />, makeCheckoutState({ step: 'result' }))
    expect(screen.getByRole('heading', { name: 'Consultando el resultado de tu pago' })).toBeInTheDocument()
    expect(getTransaction).not.toHaveBeenCalled()
  })

  it('PENDING sondea cada 2 s y no muestra cuenta regresiva', async () => {
    getTransaction.mockResolvedValue(makeTransaction('PENDING'))
    renderWithStore(<ResultView />, resultState('PENDING'))
    expect(getTransaction).toHaveBeenCalledTimes(1)
    await advance(2000)
    expect(getTransaction).toHaveBeenCalledTimes(2)
    await advance(4000)
    expect(getTransaction).toHaveBeenCalledTimes(4)
    expect(screen.queryByText(/Volvemos a la tienda/)).not.toBeInTheDocument()
  })

  it('deja de sondear a las 20 consultas', async () => {
    getTransaction.mockResolvedValue(makeTransaction('PENDING'))
    renderWithStore(<ResultView />, resultState('PENDING'))
    await advance(2000 * 40)
    expect(getTransaction).toHaveBeenCalledTimes(20)
  })

  it('agotadas las consultas con PENDING ofrece Consultar de nuevo, que reinicia el sondeo', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    getTransaction.mockResolvedValue(makeTransaction('PENDING'))
    renderWithStore(<ResultView />, resultState('PENDING'))
    await advance(2000 * 25)
    expect(getTransaction).toHaveBeenCalledTimes(20)
    expect(screen.getByText(/Todavía no tenemos la respuesta del banco/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Consultar de nuevo' }))
    expect(getTransaction).toHaveBeenCalledTimes(21)
    expect(screen.queryByRole('button', { name: 'Consultar de nuevo' })).not.toBeInTheDocument()
  })

  it('sin transacción tras 20 consultas muestra el panel de fallo y permite reintentar o salir', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    getTransaction.mockRejectedValue(new ApiError(0, 'NETWORK_ERROR'))
    const { store } = renderWithStore(<ResultView />, resultState(null))
    await advance(2000 * 25)
    expect(screen.getByRole('heading', { name: 'No pudimos consultar tu pago' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Consultar de nuevo' }))
    expect(screen.getByRole('heading', { name: 'Consultando el resultado de tu pago' })).toBeInTheDocument()
    expect(getTransaction).toHaveBeenCalledTimes(21)

    await advance(2000 * 25)
    // Sin transacción el pago no está confirmado: salir pide confirmación (dos clics).
    await user.click(screen.getByRole('button', { name: 'Volver a la tienda' }))
    expect(screen.getByRole('alert')).toHaveTextContent(/Tu pago aún no está confirmado/)
    expect(store.getState().checkout.step).toBe('result')
    await user.click(screen.getByRole('button', { name: 'Sí, volver igual' }))
    expect(store.getState().checkout.step).toBe('catalog')
  })

  it('una consulta lenta no se aborta por el siguiente tick (no hay dos consultas simultáneas) y al desmontar se cancela', async () => {
    getTransaction.mockImplementationOnce(
      () => new Promise((resolve) => setTimeout(() => resolve(makeTransaction('PENDING')), 5000)),
    )
    getTransaction.mockReturnValue(new Promise(() => undefined))
    const { unmount } = renderWithStore(<ResultView />, resultState('PENDING'))
    expect(getTransaction).toHaveBeenCalledTimes(1)
    const first = getTransaction.mock.calls[0]?.[1] as AbortSignal

    await advance(2000)
    await advance(2000)
    expect(getTransaction).toHaveBeenCalledTimes(1)
    expect(first.aborted).toBe(false)

    await advance(1000) // la lenta termina a los 5 s; el siguiente tick sale 2 s después
    expect(getTransaction).toHaveBeenCalledTimes(1)
    expect(first.aborted).toBe(false)
    await advance(2000)
    expect(getTransaction).toHaveBeenCalledTimes(2)

    const second = getTransaction.mock.calls[1]?.[1] as AbortSignal
    expect(second.aborted).toBe(false)
    unmount()
    expect(second.aborted).toBe(true)
  })

  it('al desmontar con una consulta en vuelo la cancela y no programa más', async () => {
    getTransaction.mockReturnValue(new Promise(() => undefined))
    const { unmount } = renderWithStore(<ResultView />, resultState('PENDING'))
    const signal = getTransaction.mock.calls[0]?.[1] as AbortSignal
    unmount()
    expect(signal.aborted).toBe(true)
    await advance(10_000)
    expect(getTransaction).toHaveBeenCalledTimes(1)
  })

  it('al desmontar entre dos consultas cancela el temporizador pendiente', async () => {
    getTransaction.mockResolvedValue(makeTransaction('PENDING'))
    const { unmount } = renderWithStore(<ResultView />, resultState('PENDING'))
    await advance(0)
    unmount()
    await advance(10_000)
    expect(getTransaction).toHaveBeenCalledTimes(1)
  })

  describe('salida con el pago sin confirmar', () => {
    it('en PENDING el primer clic pide confirmación y el segundo reinicia el flujo', async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
      getTransaction.mockResolvedValue(makeTransaction('PENDING'))
      const { store } = renderWithStore(<ResultView />, resultState('PENDING'))

      await user.click(screen.getByRole('button', { name: 'Volver a la tienda' }))
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Tu pago aún no está confirmado. Si vuelves ahora perderás la referencia y podrías pagar dos veces.',
      )
      expect(screen.queryByRole('button', { name: 'Volver a la tienda' })).not.toBeInTheDocument()
      expect(store.getState().checkout.step).toBe('result')

      await user.click(screen.getByRole('button', { name: 'Sí, volver igual' }))
      expect(store.getState().checkout.step).toBe('catalog')
    })

    it('en el panel de fallo de consulta también pide confirmación (dos clics)', async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
      getTransaction.mockRejectedValue(new ApiError(0, 'NETWORK_ERROR'))
      const { store } = renderWithStore(<ResultView />, resultState(null))
      await advance(2000 * 25)
      expect(screen.getByRole('heading', { name: 'No pudimos consultar tu pago' })).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Volver a la tienda' }))
      expect(screen.getByRole('alert')).toBeInTheDocument()
      expect(store.getState().checkout.step).toBe('result')
      await user.click(screen.getByRole('button', { name: 'Sí, volver igual' }))
      expect(store.getState().checkout.step).toBe('catalog')
    })

    it('con un estado definitivo vuelve directo al primer clic', async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
      const { store } = renderWithStore(<ResultView />, resultState('APPROVED'))
      await user.click(screen.getByRole('button', { name: 'Volver a la tienda' }))
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(store.getState().checkout.step).toBe('catalog')
    })
  })

  describe('cuenta atrás con pausa', () => {
    const section = () => screen.getByRole('heading').closest('section') as HTMLElement

    it('el foco inicial en el título no pausa el contador', async () => {
      renderWithStore(<ResultView />, resultState('DECLINED'))
      expect(screen.getByRole('heading', { name: 'Pago rechazado' })).toHaveFocus()
      await advance(3000)
      expect(screen.getByText(/Volvemos a la tienda en 9 s/)).toBeInTheDocument()
    })

    it('se pausa con el ratón encima y se reanuda al salir', async () => {
      renderWithStore(<ResultView />, resultState('DECLINED'))
      await advance(2000)
      fireEvent.mouseEnter(section())
      await advance(5000)
      expect(screen.getByText(/Volvemos a la tienda en 10 s/)).toBeInTheDocument()
      fireEvent.mouseLeave(section())
      await advance(3000)
      expect(screen.getByText(/Volvemos a la tienda en 7 s/)).toBeInTheDocument()
    })

    it('se pausa mientras un control tiene el foco y se reanuda al perderlo', async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
      const { store } = renderWithStore(<ResultView />, resultState('DECLINED'))
      await user.tab()
      const button = screen.getByRole('button', { name: 'Volver a la tienda' })
      expect(button).toHaveFocus()
      await advance(20_000)
      expect(screen.getByText(/Volvemos a la tienda en 12 s/)).toBeInTheDocument()
      expect(store.getState().checkout.step).toBe('result')

      act(() => button.blur())
      await advance(4000)
      expect(screen.getByText(/Volvemos a la tienda en 8 s/)).toBeInTheDocument()
    })
  })

  it('deja de sondear cuando el estado cambia y arranca la cuenta regresiva', async () => {
    getTransaction.mockResolvedValue(makeTransaction('APPROVED'))
    const { store } = renderWithStore(<ResultView />, resultState('PENDING'))
    await advance(0)
    expect(store.getState().checkout.transaction?.status).toBe('APPROVED')
    await advance(10_000)
    expect(getTransaction).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('heading', { name: '¡Pago aprobado!' })).toBeInTheDocument()
    expect(screen.getByText(/Volvemos a la tienda en 2 s/)).toBeInTheDocument()
  })

  it('un error al consultar no cambia la pantalla', async () => {
    getTransaction.mockRejectedValue(new ApiError(0, 'NETWORK_ERROR'))
    const { store } = renderWithStore(<ResultView />, resultState('PENDING'))
    await advance(0)
    expect(store.getState().checkout.step).toBe('result')
    expect(screen.getByRole('heading', { name: 'Confirmando tu pago…' })).toBeInTheDocument()
  })

  it('en estado final cuenta 12 s y vuelve al catálogo', async () => {
    const { store } = renderWithStore(<ResultView />, resultState('DECLINED'))
    expect(screen.getByText('Volvemos a la tienda en 12 s con el inventario actualizado.')).toBeInTheDocument()
    await advance(3000)
    expect(screen.getByText(/Volvemos a la tienda en 9 s/)).toBeInTheDocument()
    expect(store.getState().checkout.step).toBe('result')
    await advance(9000)
    expect(store.getState().checkout.step).toBe('catalog')
  })

  it('Volver a la tienda reinicia el flujo', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    getTransaction.mockResolvedValue(makeTransaction('PENDING'))
    const { store } = renderWithStore(<ResultView />, resultState('PENDING'))
    await user.click(screen.getByRole('button', { name: 'Volver a la tienda' }))
    expect(store.getState().checkout.step).toBe('result')
    await user.click(screen.getByRole('button', { name: 'Sí, volver igual' }))
    expect(store.getState().checkout.step).toBe('catalog')
    expect(store.getState().checkout.transaction).toBeNull()
  })
})

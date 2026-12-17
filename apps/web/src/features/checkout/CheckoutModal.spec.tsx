import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { ApiError } from '../../lib/api'
import { messageFor } from '../../lib/errors'
import { tokenizeCard } from '../../lib/gateway'
import { customerFixture, deliveryFixture, makeCheckoutState } from '../../test/fixtures'
import { renderWithStore } from '../../test/render'
import { CheckoutModal } from './CheckoutModal'

jest.mock('sonner', () => ({ toast: { error: jest.fn() }, Toaster: () => null }))
jest.mock('../../lib/gateway', () => ({ tokenizeCard: jest.fn() }))

const tokenize = jest.mocked(tokenizeCard)
const detailsState = () => makeCheckoutState({ step: 'details', selection: { productId: 'p1', quantity: 1 } })

async function fillValidForm(user: ReturnType<typeof userEvent.setup>, includeBuyer = true) {
  await user.type(screen.getByLabelText('Número de tarjeta'), '4242424242424242')
  await user.type(screen.getByLabelText('Nombre en la tarjeta'), 'Ana Pérez')
  await user.type(screen.getByLabelText('Vence (MM/AA)'), '1299')
  await user.type(screen.getByLabelText('Código (CVC)'), '737')
  if (!includeBuyer) return
  await user.type(screen.getByLabelText('Nombre completo'), '  Ana Pérez Gómez ')
  await user.type(screen.getByLabelText('Correo'), 'ANA@Correo.com')
  await user.type(screen.getByLabelText('Teléfono'), '300 123 4567')
  await user.type(screen.getByLabelText('Dirección'), 'Calle 10 # 20-30')
  await user.type(screen.getByLabelText('Ciudad'), 'Medellín')
  await user.type(screen.getByLabelText('Departamento'), 'Antioquia')
}

beforeEach(() => jest.clearAllMocks())

describe('CheckoutModal', () => {
  it('precarga comprador y entrega del store pero no la tarjeta', () => {
    renderWithStore(
      <CheckoutModal />,
      makeCheckoutState({ ...detailsState(), customer: customerFixture, delivery: deliveryFixture }),
    )
    expect(screen.getByLabelText('Nombre completo')).toHaveValue('Ana Pérez')
    expect(screen.getByLabelText('Correo')).toHaveValue('ana@correo.com')
    expect(screen.getByLabelText('Teléfono')).toHaveValue('3001234567')
    expect(screen.getByLabelText('Dirección')).toHaveValue('Calle 10 # 20-30')
    expect(screen.getByLabelText('Ciudad')).toHaveValue('Medellín')
    expect(screen.getByLabelText('Departamento')).toHaveValue('Antioquia')
    expect(screen.getByLabelText('Número de tarjeta')).toHaveValue('')
  })

  it('al escribir el número lo formatea y muestra la marca', async () => {
    const user = userEvent.setup()
    renderWithStore(<CheckoutModal />, detailsState())
    await user.type(screen.getByLabelText('Número de tarjeta'), '4242424242424242')
    expect(screen.getByLabelText('Número de tarjeta')).toHaveValue('4242 4242 4242 4242')
    expect(screen.getAllByRole('img', { name: 'Visa' }).length).toBeGreaterThan(0)
  })

  it('formatea el vencimiento y limita el CVC a 3 dígitos', async () => {
    const user = userEvent.setup()
    renderWithStore(<CheckoutModal />, detailsState())
    await user.type(screen.getByLabelText('Vence (MM/AA)'), '1230')
    await user.type(screen.getByLabelText('Código (CVC)'), '98765')
    expect(screen.getByLabelText('Vence (MM/AA)')).toHaveValue('12/30')
    expect(screen.getByLabelText('Código (CVC)')).toHaveValue('987')
  })

  it('muestra el error de un campo al salir de él', async () => {
    const user = userEvent.setup()
    renderWithStore(<CheckoutModal />, detailsState())
    await user.type(screen.getByLabelText('Correo'), 'mal')
    await user.tab()
    expect(screen.getByText('Correo inválido')).toBeInTheDocument()
    expect(screen.getByLabelText('Correo')).toHaveAttribute('aria-invalid', 'true')
  })

  it('enviar vacío muestra errores y un toast sin llamar a la pasarela', async () => {
    const user = userEvent.setup()
    renderWithStore(<CheckoutModal />, detailsState())
    await user.click(screen.getByRole('button', { name: 'Continuar al resumen' }))
    expect(toast.error).toHaveBeenCalledWith('Revisa los campos marcados.')
    expect(screen.getByText('El número debe tener 16 dígitos')).toBeInTheDocument()
    expect(screen.getByText('Son 3 dígitos')).toBeInTheDocument()
    expect(tokenize).not.toHaveBeenCalled()
  })

  it('al fallar la validación enfoca el primer campo con error', async () => {
    const user = userEvent.setup()
    renderWithStore(<CheckoutModal />, detailsState())
    await user.click(screen.getByRole('button', { name: 'Continuar al resumen' }))
    await waitFor(() => expect(screen.getByLabelText('Número de tarjeta')).toHaveFocus())
  })

  it('un envío válido tokeniza y pasa a summary sin guardar número ni cvc', async () => {
    const user = userEvent.setup()
    tokenize.mockResolvedValue({ token: 'tok_test_9', brand: 'visa', lastFour: '4242' })
    const { store } = renderWithStore(<CheckoutModal />, detailsState())
    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: 'Continuar al resumen' }))

    await waitFor(() => expect(store.getState().checkout.step).toBe('summary'))
    expect(tokenize).toHaveBeenCalledWith({
      number: '4242 4242 4242 4242',
      holder: 'Ana Pérez',
      expiry: '12/99',
      cvc: '737',
    })
    const state = store.getState().checkout
    expect(state.customer).toEqual({ fullName: 'Ana Pérez Gómez', email: 'ana@correo.com', phone: '3001234567' })
    expect(state.delivery).toEqual({ address: 'Calle 10 # 20-30', city: 'Medellín', region: 'Antioquia' })
    expect(state.card).toEqual({
      token: 'tok_test_9',
      brand: 'visa',
      lastFour: '4242',
      tokenizedAt: expect.any(Number),
    })
    const serialized = JSON.stringify(state)
    expect(serialized).not.toContain('4242424242424242')
    expect(serialized).not.toContain('4242 4242 4242 4242')
    expect(serialized).not.toContain('737')
    expect(state.card).not.toHaveProperty('number')
    expect(state.card).not.toHaveProperty('cvc')
  })

  it('mientras tokeniza deshabilita el botón y bloquea el cierre', async () => {
    const user = userEvent.setup()
    tokenize.mockReturnValue(new Promise(() => undefined))
    renderWithStore(<CheckoutModal />, detailsState())
    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: 'Continuar al resumen' }))
    const button = await screen.findByRole('button', { name: 'Verificando tarjeta…' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByRole('button', { name: 'Cerrar' })).not.toBeInTheDocument()
  })

  it('si tokenizeCard falla muestra un toast y reactiva el botón', async () => {
    const user = userEvent.setup()
    tokenize.mockRejectedValue(new ApiError(422, 'CARD_INVALID'))
    const { store } = renderWithStore(<CheckoutModal />, detailsState())
    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: 'Continuar al resumen' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messageFor('CARD_INVALID')))
    expect(await screen.findByRole('button', { name: 'Continuar al resumen' })).toBeEnabled()
    expect(store.getState().checkout.step).toBe('details')
  })

  it('una cancelación no muestra toast pero reactiva el botón', async () => {
    const user = userEvent.setup()
    tokenize.mockRejectedValue(new DOMException('cancelado', 'AbortError'))
    renderWithStore(<CheckoutModal />, detailsState())
    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: 'Continuar al resumen' }))
    expect(await screen.findByRole('button', { name: 'Continuar al resumen' })).toBeEnabled()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('cerrar despacha checkoutReset', async () => {
    const user = userEvent.setup()
    const { store } = renderWithStore(<CheckoutModal />, detailsState())
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(store.getState().checkout.step).toBe('catalog')
    expect(store.getState().checkout.selection).toBeNull()
  })
})

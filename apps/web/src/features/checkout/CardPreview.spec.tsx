import { render, screen } from '@testing-library/react'
import { CardPreview } from './CardPreview'

describe('CardPreview', () => {
  it('muestra los grupos del número, el titular y el vencimiento', () => {
    render(<CardPreview number="4242 4242 4242 4242" holder="  Ana Pérez " expiry="12/30" />)
    expect(screen.getAllByText('4242')).toHaveLength(4)
    expect(screen.getByText('Ana Pérez')).toBeInTheDocument()
    expect(screen.getByText('12/30')).toBeInTheDocument()
  })

  it('usa placeholders cuando no hay datos', () => {
    render(<CardPreview number="" holder="" expiry="" />)
    expect(screen.getAllByText('••••')).toHaveLength(4)
    expect(screen.getByText('Nombre Apellido')).toBeInTheDocument()
    expect(screen.getByText('MM/AA')).toBeInTheDocument()
  })

  it('completa con puntos los dígitos faltantes', () => {
    render(<CardPreview number="42424" holder="" expiry="" />)
    expect(screen.getByText('4242')).toBeInTheDocument()
    expect(screen.getByText('4•••')).toBeInTheDocument()
  })

  it('detecta la marca por el número', () => {
    const { rerender } = render(<CardPreview number="4" holder="" expiry="" />)
    expect(screen.getByRole('img', { name: 'Vista previa de la tarjeta visa' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Visa' })).toBeInTheDocument()

    rerender(<CardPreview number="5105" holder="" expiry="" />)
    expect(screen.getByRole('img', { name: 'Vista previa de la tarjeta mastercard' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Mastercard' })).toBeInTheDocument()

    rerender(<CardPreview number="9" holder="" expiry="" />)
    expect(screen.getByRole('img', { name: 'Vista previa de la tarjeta' })).toBeInTheDocument()
  })
})

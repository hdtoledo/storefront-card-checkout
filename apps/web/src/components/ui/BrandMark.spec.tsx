import { render, screen } from '@testing-library/react'
import { BrandMark } from './BrandMark'

describe('BrandMark', () => {
  it('muestra Visa', () => {
    render(<BrandMark brand="visa" />)
    expect(screen.getByRole('img', { name: 'Visa' })).toBeInTheDocument()
  })

  it('muestra Mastercard', () => {
    render(<BrandMark brand="mastercard" className="h-5" />)
    expect(screen.getByRole('img', { name: 'Mastercard' })).toHaveClass('h-5')
  })

  it('para unknown muestra un icono decorativo sin etiqueta', () => {
    const { container } = render(<BrandMark brand="unknown" />)
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })
})

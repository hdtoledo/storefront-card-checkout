import { render, screen } from '@testing-library/react'
import { ConfigErrorScreen } from './ConfigErrorScreen'

describe('ConfigErrorScreen', () => {
  it('muestra una alerta sin detalles técnicos', () => {
    render(<ConfigErrorScreen />)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Tienda no disponible')
    expect(alert).toHaveTextContent('no podemos procesar pagos')
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
  })
})

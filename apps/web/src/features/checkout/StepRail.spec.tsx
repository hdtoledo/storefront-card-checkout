import { render, screen } from '@testing-library/react'
import { StepRail } from './StepRail'

describe('StepRail', () => {
  it('marca el paso activo con aria-current y los previos como completados', () => {
    const { container } = render(<StepRail step="summary" />)
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(4)
    expect(items[2]).toHaveAttribute('aria-current', 'step')
    expect(items.filter((item) => item.hasAttribute('aria-current'))).toHaveLength(1)
    // Dos pasos completados con check; los demás muestran su número.
    expect(container.querySelectorAll('svg.lucide-check')).toHaveLength(2)
    expect(items[2]).toHaveTextContent('3Resumen')
    expect(items[3]).toHaveTextContent('4Resultado')
  })

  it('en catalog no hay pasos completados', () => {
    const { container } = render(<StepRail step="catalog" />)
    expect(screen.getAllByRole('listitem')[0]).toHaveAttribute('aria-current', 'step')
    expect(container.querySelectorAll('svg.lucide-check')).toHaveLength(0)
  })

  it('tiene navegación etiquetada', () => {
    render(<StepRail step="result" />)
    expect(screen.getByRole('navigation', { name: 'Progreso de la compra' })).toBeInTheDocument()
  })
})

import { render, screen } from '@testing-library/react'
import { ResultSkeleton } from './ResultSkeleton'

describe('ResultSkeleton', () => {
  it('marca la sección como ocupada y anuncia la consulta', () => {
    const { container } = render(<ResultSkeleton />)
    expect(container.firstElementChild).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('heading', { name: 'Consultando el resultado de tu pago' })).toBeInTheDocument()
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(8)
  })
})

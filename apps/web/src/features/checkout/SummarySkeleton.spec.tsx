import { render, screen } from '@testing-library/react'
import { SummarySkeleton } from './SummarySkeleton'

describe('SummarySkeleton', () => {
  it('oculta lo decorativo y anuncia un texto solo para lectores de pantalla', () => {
    const { container } = render(<SummarySkeleton />)
    expect(container.querySelector('[aria-hidden="true"]')).toBeInTheDocument()
    const label = screen.getByText('Calculando el resumen')
    expect(label).toHaveClass('sr-only')
    expect(label.closest('[aria-hidden="true"]')).toBeNull()
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(8)
  })
})

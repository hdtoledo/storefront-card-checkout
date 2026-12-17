import { render } from '@testing-library/react'
import { Skeleton } from './Skeleton'

describe('Skeleton', () => {
  it('se oculta a tecnologías de asistencia y acepta clases', () => {
    const { container } = render(<Skeleton className="h-4 w-10" />)
    const node = container.firstElementChild as HTMLElement
    expect(node).toHaveAttribute('aria-hidden', 'true')
    expect(node).toHaveClass('h-4', 'w-10', 'animate-pulse')
  })

  it('funciona sin className', () => {
    const { container } = render(<Skeleton />)
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true')
  })
})

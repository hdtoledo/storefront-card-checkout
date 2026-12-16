import { render } from '@testing-library/react'
import { ProductCardSkeleton } from './ProductCardSkeleton'

describe('ProductCardSkeleton', () => {
  it('es decorativo (aria-hidden) y compone varias primitivas', () => {
    const { container } = render(<ProductCardSkeleton />)
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(5)
  })
})

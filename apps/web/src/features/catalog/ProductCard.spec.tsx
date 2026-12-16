import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { formatCop } from '../../lib/money'
import { makeProduct } from '../../test/fixtures'
import { ProductCard } from './ProductCard'

describe('ProductCard', () => {
  it('muestra nombre, descripción, precio formateado y stock', () => {
    render(<ProductCard product={makeProduct()} onBuy={jest.fn()} />)
    expect(screen.getByRole('heading', { name: 'Teclado mecánico' })).toBeInTheDocument()
    expect(screen.getByText('Teclado con switches lineales')).toBeInTheDocument()
    // Intl usa espacio duro; el texto del DOM se normaliza a espacio simple.
    expect(screen.getByText(formatCop(3_100_000).replace(/\s+/g, ' '))).toBeInTheDocument()
    expect(screen.getByText('20 disponibles')).toBeInTheDocument()
  })

  it('muestra "Quedan N" con stock bajo', () => {
    render(<ProductCard product={makeProduct({ stock: 5 })} onBuy={jest.fn()} />)
    expect(screen.getByText('Quedan 5')).toBeInTheDocument()
  })

  it('muestra "Sin stock" y deshabilita todo cuando está agotado', () => {
    const onBuy = jest.fn()
    render(<ProductCard product={makeProduct({ stock: 0 })} onBuy={onBuy} />)
    expect(screen.getByText('Sin stock')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Agotado' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Sumar una unidad' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Restar una unidad' })).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('0')
  })

  it('el stepper se limita a 10 unidades', async () => {
    render(<ProductCard product={makeProduct({ stock: 50 })} onBuy={jest.fn()} />)
    const plus = screen.getByRole('button', { name: 'Sumar una unidad' })
    for (let i = 0; i < 15; i++) {
      if (!(plus as HTMLButtonElement).disabled) await userEvent.click(plus)
    }
    expect(screen.getByRole('status')).toHaveTextContent('10')
    expect(plus).toBeDisabled()
  })

  it('el stepper se limita al stock disponible', async () => {
    render(<ProductCard product={makeProduct({ stock: 3 })} onBuy={jest.fn()} />)
    const plus = screen.getByRole('button', { name: 'Sumar una unidad' })
    await userEvent.click(plus)
    await userEvent.click(plus)
    expect(screen.getByRole('status')).toHaveTextContent('3')
    expect(plus).toBeDisabled()
  })

  it('no baja de 1 y permite restar', async () => {
    render(<ProductCard product={makeProduct()} onBuy={jest.fn()} />)
    const minus = screen.getByRole('button', { name: 'Restar una unidad' })
    expect(minus).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Sumar una unidad' }))
    expect(screen.getByRole('status')).toHaveTextContent('2')
    await userEvent.click(minus)
    expect(screen.getByRole('status')).toHaveTextContent('1')
  })

  it('onBuy recibe el id y la cantidad elegida', async () => {
    const onBuy = jest.fn()
    render(<ProductCard product={makeProduct()} onBuy={onBuy} />)
    await userEvent.click(screen.getByRole('button', { name: 'Sumar una unidad' }))
    await userEvent.click(screen.getByRole('button', { name: 'Pagar con tarjeta Teclado mecánico' }))
    expect(onBuy).toHaveBeenCalledWith('p1', 2)
  })

  it('priority carga la imagen de inmediato; por defecto es diferida', () => {
    const { rerender } = render(<ProductCard product={makeProduct()} onBuy={jest.fn()} priority />)
    expect(screen.getByRole('img', { name: 'Teclado mecánico' })).toHaveAttribute('loading', 'eager')
    rerender(<ProductCard product={makeProduct()} onBuy={jest.fn()} />)
    expect(screen.getByRole('img', { name: 'Teclado mecánico' })).toHaveAttribute('loading', 'lazy')
  })
})

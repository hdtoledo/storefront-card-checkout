import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Button } from './Button'

describe('Button', () => {
  it('por defecto es type=button y ejecuta onClick', async () => {
    const onClick = jest.fn()
    render(<Button onClick={onClick}>Pagar</Button>)
    const button = screen.getByRole('button', { name: 'Pagar' })
    expect(button).toHaveAttribute('type', 'button')
    expect(button).not.toHaveAttribute('aria-busy')
    await userEvent.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('con loading se deshabilita y marca aria-busy', async () => {
    const onClick = jest.fn()
    render(
      <Button loading onClick={onClick}>
        Enviando
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'Enviando' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    await userEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('muestra el icono cuando no está cargando', () => {
    render(<Button icon={<span data-testid="icono" />}>Ok</Button>)
    expect(screen.getByTestId('icono')).toBeInTheDocument()
  })

  it('respeta disabled, type y las variantes', () => {
    const { rerender } = render(
      <Button variant="secondary" type="submit" disabled>
        A
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'A' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('type', 'submit')
    expect(button).toHaveClass('border-line')
    rerender(<Button variant="ghost">A</Button>)
    expect(screen.getByRole('button', { name: 'A' })).toHaveClass('text-ink-soft')
    rerender(<Button variant="primary">A</Button>)
    expect(screen.getByRole('button', { name: 'A' })).toHaveClass('bg-brand')
  })
})

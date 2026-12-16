import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Field } from './Field'

describe('Field', () => {
  it('asocia la etiqueta con el input', async () => {
    const onChange = jest.fn()
    render(<Field label="Correo" onChange={onChange} />)
    const input = screen.getByLabelText('Correo')
    expect(input).not.toHaveAttribute('aria-invalid')
    expect(input).not.toHaveAttribute('aria-describedby')
    await userEvent.type(input, 'a')
    expect(onChange).toHaveBeenCalled()
  })

  it('con error marca aria-invalid y lo describe', () => {
    render(<Field label="Correo" error="Correo inválido" />)
    const input = screen.getByLabelText('Correo')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    const message = screen.getByText('Correo inválido')
    expect(input).toHaveAttribute('aria-describedby', message.id)
    expect(input).toHaveAccessibleDescription('Correo inválido')
  })

  it('renderiza el adorno', () => {
    render(<Field label="Número" adornment={<span data-testid="adorno" />} className="extra" />)
    expect(screen.getByTestId('adorno')).toBeInTheDocument()
    expect(screen.getByLabelText('Número')).toHaveClass('pr-14')
  })
})

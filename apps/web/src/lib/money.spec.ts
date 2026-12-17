import { formatCop } from './money'

describe('formatCop', () => {
  it('convierte centavos a pesos con separador de miles y símbolo', () => {
    const text = formatCop(3_100_000)
    expect(text).toContain('31.000')
    expect(text).toContain('$')
  })
  it('formatea cero', () => {
    expect(formatCop(0)).toContain('0')
  })
})

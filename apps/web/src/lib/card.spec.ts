import {
  detectBrand,
  digitsOnly,
  formatCardNumber,
  formatExpiry,
  isExpiryValid,
  isValidLuhn,
  maskedLastFour,
  parseExpiry,
} from './card'

describe('card', () => {
  describe('detectBrand', () => {
    it('detecta visa por el prefijo 4', () => {
      expect(detectBrand('4242 4242 4242 4242')).toBe('visa')
    })
    it('detecta mastercard 51-55', () => {
      expect(detectBrand('5105105105105100')).toBe('mastercard')
      expect(detectBrand('5500000000000004')).toBe('mastercard')
    })
    it('detecta mastercard 2221-2720', () => {
      expect(detectBrand('2221000000000009')).toBe('mastercard')
      expect(detectBrand('2720999999999996')).toBe('mastercard')
    })
    it('devuelve unknown fuera de rango o con pocos dígitos', () => {
      expect(detectBrand('2220000000000000')).toBe('unknown')
      expect(detectBrand('2721000000000000')).toBe('unknown')
      expect(detectBrand('378282246310005')).toBe('unknown')
      expect(detectBrand('222')).toBe('unknown')
      expect(detectBrand('')).toBe('unknown')
    })
  })

  describe('isValidLuhn', () => {
    it('acepta un número válido', () => expect(isValidLuhn('4242424242424242')).toBe(true))
    it('rechaza un dígito alterado', () => expect(isValidLuhn('4242424242424241')).toBe(false))
    it('rechaza números cortos', () => expect(isValidLuhn('42424242')).toBe(false))
  })

  describe('formateo', () => {
    it('formatCardNumber agrupa de 4 en 4 y limita a 16', () => {
      expect(formatCardNumber('4242424242424242')).toBe('4242 4242 4242 4242')
      expect(formatCardNumber('42424')).toBe('4242 4')
      expect(formatCardNumber('4242-4242 4242 4242 9999')).toBe('4242 4242 4242 4242')
    })
    it('formatExpiry inserta la barra', () => {
      expect(formatExpiry('1')).toBe('1')
      expect(formatExpiry('12')).toBe('12')
      expect(formatExpiry('1230')).toBe('12/30')
      expect(formatExpiry('123099')).toBe('12/30')
    })
    it('digitsOnly y maskedLastFour', () => {
      expect(digitsOnly('4a2-4')).toBe('424')
      expect(maskedLastFour('4242 4242 4242 1234')).toBe('1234')
    })
  })

  describe('parseExpiry', () => {
    it('parsea MM/AA válido', () => {
      expect(parseExpiry('12/30')).toEqual({ month: '12', year: '30' })
    })
    it('rechaza formatos inválidos', () => {
      expect(parseExpiry('13/30')).toBeNull()
      expect(parseExpiry('1/30')).toBeNull()
      expect(parseExpiry('00/30')).toBeNull()
      expect(parseExpiry('')).toBeNull()
    })
  })

  describe('isExpiryValid', () => {
    const now = new Date(2026, 5, 15, 12, 0, 0) // junio 2026
    it('el mes actual sigue vigente', () => expect(isExpiryValid('06/26', now)).toBe(true))
    it('un mes futuro es válido', () => expect(isExpiryValid('01/30', now)).toBe(true))
    it('un mes pasado es inválido', () => expect(isExpiryValid('05/26', now)).toBe(false))
    it('formato inválido es inválido', () => expect(isExpiryValid('99/99', now)).toBe(false))
    it('usa la fecha actual por defecto', () => expect(isExpiryValid('12/99')).toBe(true))
  })
})

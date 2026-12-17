import { cleanPhone, emptyDetails, validateDetails, type DetailsValues } from './validation'

const valid: DetailsValues = {
  number: '4242 4242 4242 4242',
  holder: 'Ana Pérez',
  expiry: '12/99',
  cvc: '123',
  fullName: 'Ana Pérez Gómez',
  email: 'ana@correo.com',
  phone: '300 123 4567',
  address: 'Calle 10 # 20-30',
  city: 'Medellín',
  region: 'Antioquia',
}

const errorsWith = (patch: Partial<DetailsValues>) => validateDetails({ ...valid, ...patch })

describe('validateDetails', () => {
  it('datos válidos no producen errores', () => {
    expect(validateDetails(valid)).toEqual({})
  })

  it('el formulario vacío marca todos los campos', () => {
    expect(Object.keys(validateDetails(emptyDetails)).sort()).toEqual(Object.keys(emptyDetails).sort())
  })

  it('rechaza un número con Luhn incorrecto', () => {
    expect(errorsWith({ number: '4242 4242 4242 4241' }).number).toBe('El número de tarjeta no es válido')
  })

  it('rechaza un número de 15 dígitos', () => {
    expect(errorsWith({ number: '4242 4242 4242 424' }).number).toBe('El número debe tener 16 dígitos')
  })

  it('rechaza una marca desconocida con Luhn válido', () => {
    expect(errorsWith({ number: '6011 1111 1111 1117' }).number).toBe('Solo aceptamos Visa y Mastercard')
  })

  it('rechaza un titular con números', () => {
    expect(errorsWith({ holder: 'Ana 123' }).holder).toBe('Usa solo letras (3 a 40 caracteres)')
    expect(errorsWith({ holder: '   ' }).holder).toBe('Escribe el nombre como aparece en la tarjeta')
  })

  it('rechaza un vencimiento vencido o mal formado', () => {
    expect(errorsWith({ expiry: '01/20' }).expiry).toBe('Fecha inválida o vencida (MM/AA)')
    expect(errorsWith({ expiry: '1/30' }).expiry).toBe('Fecha inválida o vencida (MM/AA)')
  })

  it('rechaza un CVC de 2 dígitos', () => {
    expect(errorsWith({ cvc: '12' }).cvc).toBe('Son 3 dígitos')
  })

  it('rechaza un correo inválido', () => {
    expect(errorsWith({ email: 'no-es-correo' }).email).toBe('Correo inválido')
  })

  it('normaliza el correo antes de validar', () => {
    expect(errorsWith({ email: '  ANA@Correo.COM ' })).toEqual({})
  })

  it('rechaza un teléfono con letras o muy corto', () => {
    expect(errorsWith({ phone: '300abc4567' }).phone).toBe('Teléfono inválido (7 a 15 dígitos)')
    expect(errorsWith({ phone: '123' }).phone).toBe('Teléfono inválido (7 a 15 dígitos)')
  })

  it('acepta teléfono con prefijo y separadores', () => {
    expect(errorsWith({ phone: '+57 (300) 123-4567' })).toEqual({})
  })

  it('rechaza una dirección corta', () => {
    expect(errorsWith({ address: 'Cl 1' }).address).toBe('La dirección es muy corta')
  })

  it('rechaza nombre, ciudad y departamento demasiado cortos', () => {
    const errors = errorsWith({ fullName: 'Al', city: 'M', region: 'A' })
    expect(errors.fullName).toBe('Escribe tu nombre completo')
    expect(errors.city).toBe('Ciudad inválida')
    expect(errors.region).toBe('Departamento inválido')
  })
})

describe('cleanPhone', () => {
  it('quita espacios, paréntesis, puntos y guiones', () => {
    expect(cleanPhone('+57 (300) 123-45.67')).toBe('+573001234567')
  })
})

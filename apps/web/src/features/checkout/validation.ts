import { z } from 'zod'
import { detectBrand, digitsOnly, isExpiryValid, isValidLuhn } from '../../lib/card'

export interface DetailsValues {
  number: string
  holder: string
  expiry: string
  cvc: string
  fullName: string
  email: string
  phone: string
  address: string
  city: string
  region: string
}

export type DetailsErrors = Partial<Record<keyof DetailsValues, string>>

export const emptyDetails: DetailsValues = {
  number: '',
  holder: '',
  expiry: '',
  cvc: '',
  fullName: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  region: '',
}

const required = (message: string) => z.string().trim().min(1, message)

export const cleanPhone = (value: string): string => value.replace(/[\s().-]/g, '')

const schema = z.object({
  number: z
    .string()
    .refine((value) => digitsOnly(value).length === 16, 'El número debe tener 16 dígitos')
    .refine(isValidLuhn, 'El número de tarjeta no es válido')
    .refine((value) => detectBrand(value) !== 'unknown', 'Solo aceptamos Visa y Mastercard'),
  holder: required('Escribe el nombre como aparece en la tarjeta').regex(
    /^[\p{L} .'-]{3,40}$/u,
    'Usa solo letras (3 a 40 caracteres)',
  ),
  expiry: z.string().refine((value) => isExpiryValid(value), 'Fecha inválida o vencida (MM/AA)'),
  cvc: z.string().regex(/^\d{3}$/, 'Son 3 dígitos'),
  fullName: required('Escribe tu nombre completo').min(3, 'Escribe tu nombre completo').max(120),
  email: z.string().trim().toLowerCase().pipe(z.email('Correo inválido').max(254)),
  phone: z
    .string()
    .transform(cleanPhone)
    .pipe(z.string().regex(/^\+?[0-9]{7,15}$/, 'Teléfono inválido (7 a 15 dígitos)')),
  address: required('Escribe la dirección de entrega').min(5, 'La dirección es muy corta').max(200),
  city: required('Escribe la ciudad').min(2, 'Ciudad inválida').max(80),
  region: required('Escribe el departamento').min(2, 'Departamento inválido').max(80),
})

/** Un mensaje por campo (el primero que falle); vacío si todo es válido. */
export function validateDetails(values: DetailsValues): DetailsErrors {
  const result = schema.safeParse(values)
  if (result.success) return {}
  const errors: DetailsErrors = {}
  for (const issue of result.error.issues) {
    const field = issue.path[0] as keyof DetailsValues
    errors[field] ??= issue.message
  }
  return errors
}

export type CardBrand = 'visa' | 'mastercard' | 'unknown'

export const digitsOnly = (value: string): string => value.replace(/\D/g, '')

/** Visa empieza en 4; Mastercard en 51-55 o 2221-2720. */
export function detectBrand(number: string): CardBrand {
  const digits = digitsOnly(number)
  if (/^4/.test(digits)) return 'visa'
  if (/^5[1-5]/.test(digits)) return 'mastercard'
  const prefix4 = Number(digits.slice(0, 4))
  if (digits.length >= 4 && prefix4 >= 2221 && prefix4 <= 2720) return 'mastercard'
  return 'unknown'
}

/** Algoritmo de Luhn: detecta errores de digitación en el número. */
export function isValidLuhn(number: string): boolean {
  const digits = digitsOnly(number)
  if (digits.length < 12) return false
  let sum = 0
  let double = false
  for (let index = digits.length - 1; index >= 0; index--) {
    let digit = Number(digits[index])
    if (double) {
      digit *= 2
      if (digit > 9) digit -= 9
    }
    sum += digit
    double = !double
  }
  return sum % 10 === 0
}

/** Visa y Mastercard: 16 dígitos agrupados de 4 en 4. */
export function formatCardNumber(raw: string): string {
  return digitsOnly(raw)
    .slice(0, 16)
    .replace(/(.{4})/g, '$1 ')
    .trim()
}

/** Inserta la barra al escribir: "1230" -> "12/30". */
export function formatExpiry(raw: string): string {
  const digits = digitsOnly(raw).slice(0, 4)
  return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits
}

export function parseExpiry(value: string): { month: string; year: string } | null {
  const match = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(value)
  return match ? { month: match[1] as string, year: match[2] as string } : null
}

/** Vigente hasta el último día del mes indicado. */
export function isExpiryValid(value: string, now: Date = new Date()): boolean {
  const parsed = parseExpiry(value)
  if (!parsed) return false
  const endOfMonth = new Date(2000 + Number(parsed.year), Number(parsed.month), 0, 23, 59, 59)
  return endOfMonth.getTime() >= now.getTime()
}

export const maskedLastFour = (number: string): string => digitsOnly(number).slice(-4)

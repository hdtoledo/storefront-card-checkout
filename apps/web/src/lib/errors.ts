import { toast } from 'sonner'
import { ApiError } from './api'

const MESSAGES: Record<string, string> = {
  NETWORK_ERROR: 'No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.',
  GATEWAY_UNAVAILABLE: 'El procesador de pagos no responde. Inténtalo de nuevo en un momento.',
  CARD_INVALID: 'La tarjeta no fue aceptada. Revisa el número, la fecha y el código.',
  CARD_EXPIRED: 'La verificación de tu tarjeta caducó. Vuelve a ingresarla para pagar.',
  OUT_OF_STOCK: 'Ese producto se agotó mientras comprabas. Actualizamos el inventario.',
  PRODUCT_NOT_FOUND: 'Ese producto ya no está disponible.',
  VALIDATION_ERROR: 'Algunos datos no son válidos. Revísalos e inténtalo de nuevo.',
  IDEMPOTENCY_CONFLICT: 'Cambiaste los datos de la compra. Intenta el pago otra vez.',
  PAYMENT_DATA_REJECTED: 'El banco no aceptó los datos de la tarjeta. Prueba con otra tarjeta.',
  PAYMENT_PROVIDER_UNAVAILABLE:
    'El procesador de pagos tardó en responder. Estamos confirmando tu pago.',
  RATE_LIMITED: 'Demasiados intentos seguidos. Espera un minuto e inténtalo de nuevo.',
  TRANSACTION_NOT_FOUND: 'No encontramos esa transacción.',
  AMOUNT_TOO_LARGE: 'El monto de la compra supera el máximo permitido.',
}

const FALLBACK = 'Ocurrió un error inesperado. Inténtalo de nuevo.'

export const messageFor = (code: string): string => MESSAGES[code] ?? FALLBACK

/** Código estable de cualquier error capturado (nunca se muestra el `message` crudo). */
export function codeOf(error: unknown): string {
  return error instanceof ApiError ? error.code : 'UNKNOWN_ERROR'
}

export const isAbort = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'AbortError'

/** Toast de error para respuestas 4xx/5xx. */
export function notifyError(code: string): void {
  toast.error(messageFor(code))
}

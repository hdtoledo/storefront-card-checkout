import { z } from 'zod'

export interface AppConfig {
  apiUrl: string
  paymentApiUrl: string
  /** Llave PÚBLICA de la pasarela: solo sirve para tokenizar tarjetas, no para cobrar. */
  paymentPublicKey: string
}

declare global {
  interface Window {
    __APP_CONFIG__?: unknown
  }
}

/** Solo en desarrollo local: valores por defecto de la configuración y Redux DevTools. */
export const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)

const url = z
  .url()
  .refine((value) => isLocal || value.startsWith('https://'), 'debe usar https fuera de local')

const configSchema = z.object({
  apiUrl: url,
  paymentApiUrl: url,
  // Rechaza una llave privada (prv_…) puesta por error: solo se admiten llaves públicas.
  paymentPublicKey: z.string().regex(/^pub_(test|prod|stagtest|stagprod)_[A-Za-z0-9]+$/),
})

const LOCAL_DEFAULTS = {
  apiUrl: 'http://localhost:3001/api/v1',
  // Marcador: la URL real de la pasarela siempre viene de `config.js`.
  paymentApiUrl: 'https://sandbox.payment-provider.example/v1',
  paymentPublicKey: '',
}

/**
 * Configuración en tiempo de ejecución (`/config.js`, generado al desplegar): el mismo build sirve
 * para cualquier entorno sin recompilar. Falla cerrada: fuera de local no hay valores por defecto,
 * y una configuración inválida (https, llave pública) impide arrancar en lugar de usar localhost.
 */
const candidate = isLocal
  ? { ...LOCAL_DEFAULTS, ...(typeof window.__APP_CONFIG__ === 'object' ? window.__APP_CONFIG__ : {}) }
  : window.__APP_CONFIG__

const parsed = configSchema.safeParse(candidate)

export const configError: string | null = parsed.success
  ? null
  : 'La configuración de la aplicación falta o no es válida.'

export const env: AppConfig = parsed.success ? parsed.data : LOCAL_DEFAULTS

import { z } from 'zod'

const STORAGE_KEY = 'checkout:v1'
/** El token de tarjeta caduca pronto en la pasarela: pasado este plazo se descarta. */
export const CARD_TOKEN_TTL_MS = 10 * 60 * 1000
/** Los datos del comprador (nombre, correo, dirección) no se conservan indefinidamente en el equipo. */
export const PROGRESS_TTL_MS = 30 * 60 * 1000

export const persistedSchema = z.object({
  version: z.literal(1),
  step: z.enum(['catalog', 'details', 'summary', 'result']),
  selection: z.object({ productId: z.uuid(), quantity: z.number().int().min(1).max(10) }).nullable(),
  customer: z
    .object({ fullName: z.string().max(120), email: z.string().max(254), phone: z.string().max(20) })
    .nullable(),
  delivery: z
    .object({ address: z.string().max(200), city: z.string().max(80), region: z.string().max(80) })
    .nullable(),
  // Solo el token y datos de visualización. NUNCA número completo ni CVC.
  card: z
    .object({
      token: z.string().max(200),
      brand: z.enum(['visa', 'mastercard', 'unknown']),
      lastFour: z.string().length(4),
      tokenizedAt: z.number(),
    })
    .nullable(),
  idempotencyKey: z.uuid().nullable(),
  transactionId: z.uuid().nullable(),
})

export type PersistedCheckout = z.infer<typeof persistedSchema>

const storedSchema = persistedSchema.extend({ savedAt: z.number() })

/**
 * Lee el progreso guardado. Cualquier dato corrupto, de otra versión o caducado se descarta:
 * el almacenamiento local es entrada no confiable.
 */
export function loadPersisted(now: number = Date.now()): PersistedCheckout | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = storedSchema.safeParse(JSON.parse(raw))
    if (!parsed.success) return null

    const { savedAt, ...state } = parsed.data
    if (now - savedAt > PROGRESS_TTL_MS) {
      clearPersisted()
      return null
    }
    const card = state.card && now - state.card.tokenizedAt <= CARD_TOKEN_TTL_MS ? state.card : null
    return { ...state, card, step: normalizeStep({ ...state, card }) }
  } catch {
    return null
  }
}

/**
 * Un paso solo es válido si existen los datos que necesita. Si ya existe una transacción, SIEMPRE se
 * va al resultado: puede estar cobrada y hay que conciliarla antes de permitir otra compra.
 */
function normalizeStep(state: PersistedCheckout): PersistedCheckout['step'] {
  if (state.transactionId) return 'result'
  if (state.step === 'summary') {
    if (!state.selection) return 'catalog'
    return state.card && state.customer && state.delivery ? 'summary' : 'details'
  }
  if (state.step === 'details') return state.selection ? 'details' : 'catalog'
  return 'catalog'
}

export function savePersisted(state: PersistedCheckout, now: number = Date.now()): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, savedAt: now }))
  } catch {
    // Almacenamiento lleno o bloqueado (modo privado): la app sigue funcionando sin recuperación.
  }
}

export function clearPersisted(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Sin acceso al almacenamiento: nada que limpiar.
  }
}

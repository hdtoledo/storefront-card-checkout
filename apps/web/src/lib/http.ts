export const REQUEST_TIMEOUT_MS = 15_000

/**
 * Combina la cancelación del llamador con un tiempo máximo: una API o pasarela colgada no puede
 * dejar un modal bloqueado indefinidamente.
 */
export function withTimeout(signal?: AbortSignal, ms: number = REQUEST_TIMEOUT_MS): AbortSignal {
  const timeout = AbortSignal.timeout(ms)
  return signal ? AbortSignal.any([signal, timeout]) : timeout
}

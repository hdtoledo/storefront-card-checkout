export const REQUEST_TIMEOUT_MS = 15_000
/** El cobro puede tardar: el servidor sondea a la pasarela hasta ~36 s; queda bajo el límite del balanceador. */
export const PAYMENT_TIMEOUT_MS = 50_000

export interface TimedSignal {
  signal: AbortSignal
  /** Libera el temporizador y el listener; hay que llamarlo cuando la petición termina. */
  dispose: () => void
}

/**
 * Combina la cancelación del llamador con un tiempo máximo: una API o pasarela colgada no puede dejar
 * un modal bloqueado indefinidamente. Implementación manual con AbortController: `AbortSignal.any` y
 * `AbortSignal.timeout` no existen en Safari/iOS < 17.4 ni en navegadores algo antiguos.
 */
export function withTimeout(signal?: AbortSignal, ms: number = REQUEST_TIMEOUT_MS): TimedSignal {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new DOMException('Timeout', 'TimeoutError')), ms)
  const onAbort = () => controller.abort(signal?.reason)

  if (signal?.aborted) onAbort()
  else signal?.addEventListener('abort', onAbort, { once: true })

  return {
    signal: controller.signal,
    dispose: () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    },
  }
}

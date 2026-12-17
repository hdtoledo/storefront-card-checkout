import { PAYMENT_TIMEOUT_MS, REQUEST_TIMEOUT_MS, withTimeout } from './http'

afterEach(() => jest.useRealTimers())

describe('withTimeout', () => {
  it('expone los plazos: 15 s por defecto y 50 s para el cobro', () => {
    expect(REQUEST_TIMEOUT_MS).toBe(15_000)
    expect(PAYMENT_TIMEOUT_MS).toBe(50_000)
  })

  it('sin señal del llamador devuelve una señal que aún no está abortada', () => {
    const timed = withTimeout()
    expect(timed.signal.aborted).toBe(false)
    timed.dispose()
  })

  it('se aborta con TimeoutError al agotarse el tiempo', () => {
    jest.useFakeTimers()
    const timed = withTimeout(undefined, 1000)
    jest.advanceTimersByTime(999)
    expect(timed.signal.aborted).toBe(false)
    jest.advanceTimersByTime(1)
    expect(timed.signal.aborted).toBe(true)
    expect(timed.signal.reason).toBeInstanceOf(DOMException)
    expect((timed.signal.reason as DOMException).name).toBe('TimeoutError')
  })

  it('usa 15 s por defecto', () => {
    jest.useFakeTimers()
    const timed = withTimeout()
    jest.advanceTimersByTime(14_999)
    expect(timed.signal.aborted).toBe(false)
    jest.advanceTimersByTime(1)
    expect(timed.signal.aborted).toBe(true)
  })

  it('se aborta con el motivo del llamador cuando este cancela', () => {
    const controller = new AbortController()
    const timed = withTimeout(controller.signal)
    expect(timed.signal.aborted).toBe(false)
    const reason = new Error('cancelado por el usuario')
    controller.abort(reason)
    expect(timed.signal.aborted).toBe(true)
    expect(timed.signal.reason).toBe(reason)
    timed.dispose()
  })

  it('si el llamador ya venía abortado, la señal queda abortada de inmediato', () => {
    const controller = new AbortController()
    const reason = new Error('previo')
    controller.abort(reason)
    const timed = withTimeout(controller.signal)
    expect(timed.signal.aborted).toBe(true)
    expect(timed.signal.reason).toBe(reason)
    timed.dispose()
  })

  it('dispose evita el aborto posterior por timeout', () => {
    jest.useFakeTimers()
    const timed = withTimeout(undefined, 1000)
    timed.dispose()
    jest.advanceTimersByTime(5000)
    expect(timed.signal.aborted).toBe(false)
  })

  it('dispose evita el aborto posterior por el llamador', () => {
    const controller = new AbortController()
    const timed = withTimeout(controller.signal)
    timed.dispose()
    controller.abort()
    expect(timed.signal.aborted).toBe(false)
  })

  it('funciona sin AbortSignal.any ni AbortSignal.timeout (Safari < 17.4)', () => {
    jest.useFakeTimers()
    const original = { any: AbortSignal.any, timeout: AbortSignal.timeout }
    const holder = AbortSignal as unknown as Record<string, unknown>
    delete holder.any
    delete holder.timeout
    try {
      expect('any' in AbortSignal).toBe(false)
      expect('timeout' in AbortSignal).toBe(false)

      const controller = new AbortController()
      const byCaller = withTimeout(controller.signal, 1000)
      const byTime = withTimeout(undefined, 1000)
      controller.abort()
      expect(byCaller.signal.aborted).toBe(true)
      jest.advanceTimersByTime(1000)
      expect(byTime.signal.aborted).toBe(true)
    } finally {
      holder.any = original.any
      holder.timeout = original.timeout
    }
  })
})

import { REQUEST_TIMEOUT_MS, withTimeout } from './http'

describe('withTimeout', () => {
  it('expone un plazo máximo de 15 s', () => {
    expect(REQUEST_TIMEOUT_MS).toBe(15_000)
  })

  it('sin señal del llamador devuelve una señal que aún no está abortada', () => {
    expect(withTimeout().aborted).toBe(false)
  })

  it('se aborta al agotarse el tiempo', async () => {
    const signal = withTimeout(undefined, 10)
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(signal.aborted).toBe(true)
  })

  it('se aborta cuando el llamador cancela', () => {
    const controller = new AbortController()
    const signal = withTimeout(controller.signal)
    expect(signal.aborted).toBe(false)
    controller.abort()
    expect(signal.aborted).toBe(true)
  })
})

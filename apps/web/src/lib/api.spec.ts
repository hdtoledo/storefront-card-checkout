import { z } from 'zod'
import { env } from '../env'
import { makeProduct, makeQuote, makeTransaction } from '../test/fixtures'
import { api, ApiError, request } from './api'

const fetchMock = jest.fn()

function respond(status: number, body: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response
}

function lastCall(): { url: string; init: RequestInit } {
  const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1] as [string, RequestInit]
  return { url, init }
}

beforeEach(() => {
  fetchMock.mockReset()
  Object.defineProperty(globalThis, 'fetch', { value: fetchMock, configurable: true, writable: true })
})

const schema = z.object({ value: z.number() })

describe('request', () => {
  it('devuelve los datos validados con el schema', async () => {
    fetchMock.mockResolvedValue(respond(200, { value: 7 }))
    await expect(request('/x', schema)).resolves.toEqual({ value: 7 })
    expect(lastCall().url).toBe(`${env.apiUrl}/x`)
  })

  it('convierte un error estándar en ApiError con status, code y fieldErrors', async () => {
    fetchMock.mockResolvedValue(
      respond(422, { code: 'VALIDATION_ERROR', statusCode: 422, fieldErrors: { email: ['inválido'] } }),
    )
    const error = await request('/x', schema).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 422, code: 'VALIDATION_ERROR', fieldErrors: { email: ['inválido'] } })
  })

  it('usa UNKNOWN_ERROR cuando el cuerpo de error no es estándar', async () => {
    fetchMock.mockResolvedValue(respond(500, { algo: 'raro' }))
    await expect(request('/x', schema)).rejects.toMatchObject({ status: 500, code: 'UNKNOWN_ERROR' })
  })

  it('usa UNKNOWN_ERROR cuando el cuerpo de error no es JSON', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => {
        throw new SyntaxError('no json')
      },
    })
    await expect(request('/x', schema)).rejects.toMatchObject({ status: 500, code: 'UNKNOWN_ERROR' })
  })

  it('una respuesta ok con forma inválida es ApiError 502 INVALID_RESPONSE', async () => {
    fetchMock.mockResolvedValue(respond(200, { value: 'no es número' }))
    await expect(request('/x', schema)).rejects.toMatchObject({ status: 502, code: 'INVALID_RESPONSE' })
  })

  it('un fallo de red es NETWORK_ERROR', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(request('/x', schema)).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' })
  })

  it('si la señal está abortada relanza el error original', async () => {
    const controller = new AbortController()
    controller.abort()
    const original = new DOMException('cancelado', 'AbortError')
    fetchMock.mockRejectedValue(original)
    await expect(request('/x', schema, { signal: controller.signal })).rejects.toBe(original)
  })

  it('la señal enviada a fetch se aborta con la del llamador', async () => {
    const controller = new AbortController()
    fetchMock.mockReturnValue(new Promise(() => undefined))
    void request('/x', schema, { signal: controller.signal })
    const sent = lastCall().init.signal as AbortSignal
    expect(sent.aborted).toBe(false)
    controller.abort()
    expect(sent.aborted).toBe(true)
  })

  it('sin señal del llamador, fetch recibe igualmente una señal propia', async () => {
    fetchMock.mockResolvedValue(respond(200, { value: 1 }))
    await request('/x', schema)
    expect(lastCall().init.signal).toBeInstanceOf(AbortSignal)
  })

  it('libera el temporizador (clearTimeout) tras una respuesta correcta', async () => {
    const spy = jest.spyOn(globalThis, 'clearTimeout')
    fetchMock.mockResolvedValue(respond(200, { value: 1 }))
    await request('/x', schema)
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })

  it('libera el temporizador (clearTimeout) tras un error de red', async () => {
    const spy = jest.spyOn(globalThis, 'clearTimeout')
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(request('/x', schema)).rejects.toMatchObject({ code: 'NETWORK_ERROR' })
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })

  it('si vence el plazo (señal propia, no del llamador) es NETWORK_ERROR', async () => {
    fetchMock.mockRejectedValue(new DOMException('tiempo agotado', 'TimeoutError'))
    await expect(request('/x', schema, { signal: new AbortController().signal })).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
    })
  })

  it('envía Content-Type solo cuando hay body', async () => {
    fetchMock.mockResolvedValue(respond(200, { value: 1 }))
    await request('/x', schema)
    expect(lastCall().init.headers).not.toHaveProperty('Content-Type')
    expect(lastCall().init.body).toBeUndefined()

    await request('/x', schema, { method: 'POST', body: { a: 1 } })
    expect(lastCall().init.headers).toHaveProperty('Content-Type', 'application/json')
    expect(lastCall().init.body).toBe(JSON.stringify({ a: 1 }))
  })
})

describe('api', () => {
  it('listProducts pide /products', async () => {
    fetchMock.mockResolvedValue(respond(200, [makeProduct()]))
    await expect(api.listProducts()).resolves.toEqual([makeProduct()])
    expect(lastCall().url).toBe(`${env.apiUrl}/products`)
  })

  it('getQuote codifica productId y quantity', async () => {
    fetchMock.mockResolvedValue(respond(200, makeQuote()))
    await api.getQuote('a b/c', 3)
    expect(lastCall().url).toBe(`${env.apiUrl}/quotes?productId=a%20b%2Fc&quantity=3`)
  })

  it('createTransaction hace POST con Idempotency-Key y body', async () => {
    fetchMock.mockResolvedValue(respond(201, makeTransaction('PENDING')))
    const payload = {
      productId: 'p1',
      quantity: 2,
      customer: { fullName: 'Ana Pérez', email: 'ana@correo.com', phone: '3001234567' },
      delivery: { address: 'Calle 10 # 20-30', city: 'Medellín', region: 'Antioquia', phone: '3001234567' },
    }
    await api.createTransaction(payload, 'key-1')
    const { url, init } = lastCall()
    expect(url).toBe(`${env.apiUrl}/transactions`)
    expect(init.method).toBe('POST')
    expect(init.headers).toHaveProperty('Idempotency-Key', 'key-1')
    expect(init.body).toBe(JSON.stringify(payload))
  })

  it('payTransaction hace POST /transactions/:id/payment con token y cuotas', async () => {
    fetchMock.mockResolvedValue(respond(200, makeTransaction('APPROVED')))
    await api.payTransaction('tx/1', 'tok_test', 1)
    const { url, init } = lastCall()
    expect(url).toBe(`${env.apiUrl}/transactions/tx%2F1/payment`)
    expect(init.method).toBe('POST')
    expect(init.body).toBe(JSON.stringify({ cardToken: 'tok_test', installments: 1 }))
  })

  describe('plazos', () => {
    afterEach(() => jest.useRealTimers())

    async function sentSignalAfter(call: () => Promise<unknown>, ms: number[]): Promise<boolean[]> {
      jest.useFakeTimers()
      fetchMock.mockReturnValue(new Promise(() => undefined))
      void call()
      const sent = lastCall().init.signal as AbortSignal
      const states: boolean[] = []
      let elapsed = 0
      for (const target of ms) {
        jest.advanceTimersByTime(target - elapsed)
        elapsed = target
        states.push(sent.aborted)
      }
      return states
    }

    it('payTransaction usa 50 s: a los 15 s no aborta y a los 50 s sí', async () => {
      const states = await sentSignalAfter(() => api.payTransaction('tx-1', 'tok', 1), [15_000, 49_999, 50_000])
      expect(states).toEqual([false, false, true])
    })

    it.each([
      ['listProducts', () => api.listProducts()],
      ['getQuote', () => api.getQuote('p1', 1)],
      ['createTransaction', () => api.createTransaction({} as Parameters<typeof api.createTransaction>[0], 'k')],
      ['getTransaction', () => api.getTransaction('tx-1')],
    ])('%s usa 15 s', async (_name, call) => {
      const states = await sentSignalAfter(call, [14_999, 15_000])
      expect(states).toEqual([false, true])
    })
  })

  it('getTransaction pide /transactions/:id', async () => {
    fetchMock.mockResolvedValue(respond(200, makeTransaction('PENDING')))
    await api.getTransaction('tx-1')
    expect(lastCall().url).toBe(`${env.apiUrl}/transactions/tx-1`)
    expect(lastCall().init.method).toBe('GET')
  })
})

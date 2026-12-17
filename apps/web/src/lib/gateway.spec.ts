import { env } from '../env'
import { ApiError } from './api'
import { tokenizeCard, type CardInput } from './gateway'

const fetchMock = jest.fn()

function respond(status: number, body: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response
}

const card: CardInput = {
  number: '4242 4242 4242 4242',
  holder: '  Ana Pérez ',
  expiry: '12/30',
  cvc: '123',
}

beforeEach(() => {
  fetchMock.mockReset()
  Object.defineProperty(globalThis, 'fetch', { value: fetchMock, configurable: true, writable: true })
})

describe('tokenizeCard', () => {
  it('devuelve token, marca y últimos cuatro, y envía el cuerpo esperado', async () => {
    fetchMock.mockResolvedValue(respond(201, { data: { id: 'tok_test_abc' } }))
    const result = await tokenizeCard(card)

    expect(result).toEqual({ token: 'tok_test_abc', brand: 'visa', lastFour: '4242' })
    expect(JSON.stringify(result)).not.toContain('4242424242424242')

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`${env.paymentApiUrl}/tokens/cards`)
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer pub_test_abc123' })
    expect(env.paymentPublicKey).toBe('pub_test_abc123')
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(JSON.parse(init.body as string)).toEqual({
      number: '4242424242424242',
      cvc: '123',
      exp_month: '12',
      exp_year: '30',
      card_holder: 'Ana Pérez',
    })
  })

  it('con vencimiento inválido lanza CARD_INVALID sin llamar a fetch', async () => {
    await expect(tokenizeCard({ ...card, expiry: '13/30' })).rejects.toMatchObject({
      code: 'CARD_INVALID',
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([422, 400])('el estado %i se traduce a CARD_INVALID', async (status) => {
    fetchMock.mockResolvedValue(respond(status, {}))
    const error = await tokenizeCard(card).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ code: 'CARD_INVALID' })
  })

  it('un 500 es GATEWAY_UNAVAILABLE', async () => {
    fetchMock.mockResolvedValue(respond(500, {}))
    await expect(tokenizeCard(card)).rejects.toMatchObject({ code: 'GATEWAY_UNAVAILABLE' })
  })

  it('un fallo de red es GATEWAY_UNAVAILABLE', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(tokenizeCard(card)).rejects.toMatchObject({ code: 'GATEWAY_UNAVAILABLE' })
  })

  it('si la señal está abortada relanza el error original', async () => {
    const controller = new AbortController()
    controller.abort()
    const original = new DOMException('cancelado', 'AbortError')
    fetchMock.mockRejectedValue(original)
    await expect(tokenizeCard(card, controller.signal)).rejects.toBe(original)
  })

  describe('plazo y liberación del temporizador', () => {
    afterEach(() => jest.useRealTimers())

    it('la señal enviada se aborta a los 15 s', () => {
      jest.useFakeTimers()
      fetchMock.mockReturnValue(new Promise(() => undefined))
      void tokenizeCard(card)
      const sent = (fetchMock.mock.calls[0] as [string, RequestInit])[1].signal as AbortSignal
      jest.advanceTimersByTime(14_999)
      expect(sent.aborted).toBe(false)
      jest.advanceTimersByTime(1)
      expect(sent.aborted).toBe(true)
    })

    it.each([
      ['éxito', () => fetchMock.mockResolvedValue(respond(201, { data: { id: 'tok' } }))],
      ['422', () => fetchMock.mockResolvedValue(respond(422, {}))],
      ['!ok', () => fetchMock.mockResolvedValue(respond(500, {}))],
      ['fallo de red', () => fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))],
    ])('llama a clearTimeout en %s', async (_name, arrange) => {
      const spy = jest.spyOn(globalThis, 'clearTimeout')
      arrange()
      await tokenizeCard(card).catch(() => undefined)
      expect(spy).toHaveBeenCalled()
      spy.mockRestore()
    })
  })

  it('una respuesta ok con forma inválida es GATEWAY_UNAVAILABLE', async () => {
    fetchMock.mockResolvedValue(respond(200, { data: {} }))
    await expect(tokenizeCard(card)).rejects.toMatchObject({ code: 'GATEWAY_UNAVAILABLE' })
  })

  it('una respuesta ok sin JSON es GATEWAY_UNAVAILABLE', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('no json')
      },
    })
    await expect(tokenizeCard(card)).rejects.toMatchObject({ code: 'GATEWAY_UNAVAILABLE' })
  })
})

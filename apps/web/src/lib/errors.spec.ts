import { toast } from 'sonner'
import { ApiError } from './api'
import { codeOf, isAbort, messageFor, notifyError } from './errors'

jest.mock('sonner', () => ({ toast: { error: jest.fn() }, Toaster: () => null }))

describe('errors', () => {
  it('messageFor devuelve el mensaje de un código conocido', () => {
    expect(messageFor('OUT_OF_STOCK')).toMatch(/agotó/)
  })
  it('messageFor conoce CARD_EXPIRED', () => {
    expect(messageFor('CARD_EXPIRED')).toMatch(/caducó/)
  })
  it('messageFor devuelve el mensaje genérico de un código desconocido', () => {
    expect(messageFor('NO_EXISTE')).toBe('Ocurrió un error inesperado. Inténtalo de nuevo.')
  })
  it('codeOf extrae el código de un ApiError', () => {
    expect(codeOf(new ApiError(404, 'PRODUCT_NOT_FOUND'))).toBe('PRODUCT_NOT_FOUND')
  })
  it('codeOf devuelve UNKNOWN_ERROR para otros errores', () => {
    expect(codeOf(new Error('x'))).toBe('UNKNOWN_ERROR')
    expect(codeOf('texto')).toBe('UNKNOWN_ERROR')
  })
  it('isAbort reconoce un AbortError', () => {
    expect(isAbort(new DOMException('cancelado', 'AbortError'))).toBe(true)
    expect(isAbort(new DOMException('otro', 'TimeoutError'))).toBe(false)
    expect(isAbort(new Error('x'))).toBe(false)
  })
  it('notifyError muestra el toast con el mensaje del código', () => {
    notifyError('RATE_LIMITED')
    expect(toast.error).toHaveBeenCalledWith(messageFor('RATE_LIMITED'))
  })
})

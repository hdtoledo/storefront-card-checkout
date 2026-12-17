import { cn } from './cn'

describe('cn', () => {
  it('une clases y descarta valores falsos', () => {
    expect(cn('a', false, null, undefined, 'b')).toBe('a b')
  })
  it('devuelve cadena vacía sin clases', () => {
    expect(cn()).toBe('')
  })
})

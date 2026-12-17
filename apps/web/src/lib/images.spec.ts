import { PRODUCT_SIZES, productSrcSet, smallImage } from './images'

describe('imágenes de producto', () => {
  it('smallImage devuelve la variante de 400 px de una imagen WebP', () => {
    expect(smallImage('/products/mouse.webp')).toBe('/products/mouse-400.webp')
  })

  it('smallImage deja intacta una imagen que no es WebP', () => {
    expect(smallImage('/products/mouse.svg')).toBe('/products/mouse.svg')
  })

  it('productSrcSet ofrece las variantes de 400 y 800 px', () => {
    expect(productSrcSet('/products/mouse.webp')).toBe(
      '/products/mouse-400.webp 400w, /products/mouse.webp 800w',
    )
  })

  it('productSrcSet no inventa variantes para una imagen que no es WebP', () => {
    expect(productSrcSet('/products/mouse.svg')).toBeUndefined()
  })

  it('PRODUCT_SIZES cubre los tres puntos de corte de la rejilla', () => {
    expect(PRODUCT_SIZES).toContain('1024px')
    expect(PRODUCT_SIZES).toContain('640px')
  })
})

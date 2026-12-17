const WEBP = /\.webp$/

/** `sizes` del catálogo: 3 columnas en escritorio, 2 en tablet y una a casi todo el ancho en móvil. */
export const PRODUCT_SIZES = '(min-width: 1024px) 352px, (min-width: 640px) 45vw, 92vw'

/** Variante de 400 px de una imagen de producto: `/products/x.webp` → `/products/x-400.webp`. */
export function smallImage(url: string): string {
  return WEBP.test(url) ? url.replace(WEBP, '-400.webp') : url
}

/**
 * `srcset` con la versión de 400 y la de 800 px: el móvil descarga unos 4 KB en lugar de unos 14 KB.
 * Si la imagen no es WebP (p. ej. un SVG) no hay variantes y se usa el `src` tal cual.
 */
export function productSrcSet(url: string): string | undefined {
  return WEBP.test(url) ? `${smallImage(url)} 400w, ${url} 800w` : undefined
}

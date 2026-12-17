import { PackageSearch, RefreshCw } from 'lucide-react'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { Button } from '../../components/ui/Button'
import { messageFor } from '../../lib/errors'
import { productSelected } from '../checkout/checkoutSlice'
import { fetchProducts } from './catalogSlice'
import { ProductCard } from './ProductCard'
import { ProductCardSkeleton } from './ProductCardSkeleton'

const SKELETON_COUNT = 6
const GRID = 'grid gap-5 sm:grid-cols-2 lg:grid-cols-3'

export function ProductGrid() {
  const dispatch = useAppDispatch()
  const catalog = useAppSelector((state) => state.catalog)

  const onBuy = (productId: string, quantity: number) =>
    dispatch(productSelected({ productId, quantity }))

  // Primera carga: un skeleton por tarjeta con la geometría final (sin salto de layout).
  if (catalog.products.length === 0 && (catalog.status === 'idle' || catalog.status === 'loading')) {
    return (
      <div aria-busy="true" className={GRID}>
        <span role="status" className="sr-only">
          Cargando productos
        </span>
        {Array.from({ length: SKELETON_COUNT }, (_, index) => (
          <ProductCardSkeleton key={index} />
        ))}
      </div>
    )
  }

  if (catalog.status === 'error' && catalog.products.length === 0) {
    return (
      <div
        role="alert"
        className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-2xl border border-line bg-surface p-8 text-center"
      >
        <span className="grid size-14 place-items-center rounded-full bg-danger-soft text-danger">
          <PackageSearch aria-hidden="true" className="size-7" />
        </span>
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold">No pudimos cargar la tienda</h2>
          <p className="text-ink-soft">{messageFor(catalog.code)}</p>
        </div>
        <Button icon={<RefreshCw aria-hidden="true" className="size-5" />} onClick={() => dispatch(fetchProducts())}>
          Reintentar
        </Button>
      </div>
    )
  }

  if (catalog.products.length === 0) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-dashed border-line p-8 text-center">
        <h2 className="font-display text-xl font-bold">Aún no hay productos</h2>
        <p className="mt-1 text-ink-soft">Vuelve en un rato: estamos reponiendo el inventario.</p>
      </div>
    )
  }

  return (
    <div className="relative">
      {catalog.status === 'error' && (
        // Falló al actualizar: se conservan los productos pero se avisa que el stock puede estar desactualizado.
        <div
          role="alert"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-warn-soft px-4 py-3 text-sm font-medium text-warn"
        >
          <span>No pudimos actualizar el inventario: el stock mostrado puede no ser el actual.</span>
          <Button
            variant="secondary"
            className="min-h-11 px-4 text-sm"
            icon={<RefreshCw aria-hidden="true" className="size-4" />}
            onClick={() => dispatch(fetchProducts())}
          >
            Reintentar
          </Button>
        </div>
      )}
      {catalog.status === 'loading' && (
        <div className="absolute inset-x-0 -top-3 h-0.5 overflow-hidden rounded-full bg-brand/15" aria-hidden="true">
          <div className="h-full w-1/3 animate-[progress_1s_ease-in-out_infinite] bg-brand motion-reduce:animate-none" />
        </div>
      )}
      <div className={`${GRID} transition-opacity duration-200 ${catalog.status === 'loading' ? 'opacity-70' : ''}`}>
        {catalog.products.map((product, index) => (
          <ProductCard key={product.id} product={product} priority={index === 0} onBuy={onBuy} />
        ))}
      </div>
    </div>
  )
}

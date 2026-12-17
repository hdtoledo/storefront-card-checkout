import { CreditCard, Minus, Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { formatCop } from '../../lib/money'
import type { Product } from '../../lib/schemas'

const MAX_PER_ORDER = 10
const LOW_STOCK = 5

interface ProductCardProps {
  product: Product
  /** Las primeras imágenes cargan de inmediato (parte visible); el resto, diferidas. */
  priority?: boolean
  onBuy: (productId: string, quantity: number) => void
}

export function ProductCard({ product, priority = false, onBuy }: ProductCardProps) {
  const [quantity, setQuantity] = useState(1)
  const soldOut = product.stock <= 0
  const max = Math.min(product.stock, MAX_PER_ORDER)
  const safeQuantity = Math.min(quantity, Math.max(max, 1))

  return (
    // @container: la etiqueta del botón depende del ancho de la TARJETA, no de la pantalla.
    <article className="@container flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
      <div className="aspect-[4/3] bg-paper">
        <img
          src={product.imageUrl}
          alt={product.name}
          width={320}
          height={240}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          className="size-full object-cover"
        />
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold leading-tight tracking-tight">{product.name}</h2>
          <p className="line-clamp-2 text-sm leading-snug text-ink-soft">{product.description}</p>
        </div>

        <div className="mt-auto flex items-end justify-between gap-3">
          <p className="tabular font-display text-2xl font-extrabold tracking-tight">
            {formatCop(product.priceCents)}
          </p>
          <StockLabel stock={product.stock} />
        </div>

        <div className="flex items-center gap-3">
          <div
            role="group"
            aria-label={`Cantidad de ${product.name}`}
            className="flex h-12 shrink-0 items-center rounded-xl border border-line"
          >
            <button
              type="button"
              aria-label="Restar una unidad"
              disabled={soldOut || safeQuantity <= 1}
              onClick={() => setQuantity(safeQuantity - 1)}
              className="grid size-12 place-items-center rounded-l-xl text-ink-soft transition-colors duration-200 hover:bg-ink/5 disabled:text-ink/25 disabled:hover:bg-transparent"
            >
              <Minus aria-hidden="true" className="size-4" />
            </button>
            <output aria-live="polite" className="tabular w-8 text-center font-semibold">
              {soldOut ? 0 : safeQuantity}
            </output>
            <button
              type="button"
              aria-label="Sumar una unidad"
              disabled={soldOut || safeQuantity >= max}
              onClick={() => setQuantity(safeQuantity + 1)}
              className="grid size-12 place-items-center rounded-r-xl text-ink-soft transition-colors duration-200 hover:bg-ink/5 disabled:text-ink/25 disabled:hover:bg-transparent"
            >
              <Plus aria-hidden="true" className="size-4" />
            </button>
          </div>

          <Button
            className="min-w-0 flex-1 whitespace-nowrap px-3 @[24rem]:px-5"
            disabled={soldOut}
            aria-label={soldOut ? undefined : `Pagar con tarjeta ${product.name}`}
            icon={<CreditCard aria-hidden="true" className="size-5 shrink-0" />}
            onClick={() => onBuy(product.id, safeQuantity)}
          >
            {soldOut ? (
              'Agotado'
            ) : (
              <>
                {/* Con la tarjeta angosta no cabe la etiqueta completa junto al selector de cantidad. */}
                <span className="@[24rem]:hidden">Pagar</span>
                <span className="hidden @[24rem]:inline">Pagar con tarjeta</span>
              </>
            )}
          </Button>
        </div>
      </div>
    </article>
  )
}

function StockLabel({ stock }: { stock: number }) {
  if (stock <= 0) {
    return <span className="rounded-full bg-danger-soft px-2.5 py-1 text-xs font-semibold text-danger">Sin stock</span>
  }
  if (stock <= LOW_STOCK) {
    return (
      <span className="rounded-full bg-warn-soft px-2.5 py-1 text-xs font-semibold text-warn">
        Quedan {stock}
      </span>
    )
  }
  return (
    <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand-strong">
      {stock} disponibles
    </span>
  )
}

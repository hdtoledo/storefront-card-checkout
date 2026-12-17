import { CreditCard, Minus, Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { PRODUCT_SIZES, productSrcSet } from '../../lib/images'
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
    <article className="flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
      <div className="aspect-[4/3] bg-paper">
        <img
          src={product.imageUrl}
          srcSet={productSrcSet(product.imageUrl)}
          sizes={PRODUCT_SIZES}
          alt={product.name}
          width={800}
          height={600}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          decoding="async"
          className="size-full object-cover"
        />
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold leading-tight tracking-tight">{product.name}</h2>
          {/* min-h = 2 líneas: la tarjeta mide lo mismo (y como su skeleton) aunque la descripción sea corta. */}
          <p className="line-clamp-2 min-h-[2.4rem] text-sm leading-snug text-ink-soft">
            {product.description}
          </p>
        </div>

        <div className="mt-auto flex items-end justify-between gap-3">
          <p className="tabular font-display text-2xl font-extrabold tracking-tight">
            {formatCop(product.priceCents)}
          </p>
          <StockLabel stock={product.stock} />
        </div>

        {/* Selector sobre el botón: la etiqueta "Pagar con tarjeta" se lee completa en cualquier ancho. */}
        <div className="flex flex-col gap-3">
          <QuantityStepper
            productName={product.name}
            value={soldOut ? 0 : safeQuantity}
            canDecrease={!soldOut && safeQuantity > 1}
            canIncrease={!soldOut && safeQuantity < max}
            onDecrease={() => setQuantity(safeQuantity - 1)}
            onIncrease={() => setQuantity(safeQuantity + 1)}
          />

          <Button
            className="w-full"
            disabled={soldOut}
            aria-label={soldOut ? undefined : `Pagar con tarjeta ${product.name}`}
            icon={<CreditCard aria-hidden="true" className="size-5 shrink-0" />}
            onClick={() => onBuy(product.id, safeQuantity)}
          >
            {soldOut ? 'Agotado' : 'Pagar con tarjeta'}
          </Button>
        </div>
      </div>
    </article>
  )
}

interface QuantityStepperProps {
  productName: string
  value: number
  canDecrease: boolean
  canIncrease: boolean
  onDecrease: () => void
  onIncrease: () => void
}

const STEP_BUTTON =
  'grid size-12 place-items-center text-ink-soft transition-colors duration-200 hover:bg-ink/5 disabled:text-ink/25 disabled:hover:bg-transparent'

function QuantityStepper({
  productName,
  value,
  canDecrease,
  canIncrease,
  onDecrease,
  onIncrease,
}: QuantityStepperProps) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm font-medium text-ink-soft">Cantidad</span>
      <div
        role="group"
        aria-label={`Cantidad de ${productName}`}
        className="flex h-12 shrink-0 items-center rounded-xl border border-line"
      >
        <button
          type="button"
          aria-label="Restar una unidad"
          disabled={!canDecrease}
          onClick={onDecrease}
          className={`${STEP_BUTTON} rounded-l-xl`}
        >
          <Minus aria-hidden="true" className="size-4" />
        </button>
        <output aria-live="polite" className="tabular w-8 text-center font-semibold">
          {value}
        </output>
        <button
          type="button"
          aria-label="Sumar una unidad"
          disabled={!canIncrease}
          onClick={onIncrease}
          className={`${STEP_BUTTON} rounded-r-xl`}
        >
          <Plus aria-hidden="true" className="size-4" />
        </button>
      </div>
    </div>
  )
}

function StockLabel({ stock }: { stock: number }) {
  if (stock <= 0) {
    return (
      <span className="rounded-full bg-danger-soft px-2.5 py-1 text-xs font-semibold text-danger">
        Sin stock
      </span>
    )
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

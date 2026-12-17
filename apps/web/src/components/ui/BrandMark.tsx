import { CreditCard } from 'lucide-react'
import type { CardBrand } from '../../lib/card'

interface BrandMarkProps {
  brand: CardBrand
  className?: string
}

/** Marca de tarjeta detectada por el número: VISA, Mastercard o un icono neutro. */
export function BrandMark({ brand, className = 'h-7' }: BrandMarkProps) {
  if (brand === 'visa') {
    return (
      <svg viewBox="0 0 56 20" role="img" aria-label="Visa" className={className}>
        <text
          x="28"
          y="16"
          textAnchor="middle"
          fontFamily="Georgia, serif"
          fontSize="18"
          fontWeight="800"
          fontStyle="italic"
          fill="currentColor"
        >
          VISA
        </text>
      </svg>
    )
  }
  if (brand === 'mastercard') {
    return (
      <svg viewBox="0 0 40 24" role="img" aria-label="Mastercard" className={className}>
        <circle cx="14" cy="12" r="10" fill="#eb001b" />
        <circle cx="26" cy="12" r="10" fill="#f79e1b" fillOpacity=".92" />
        <path d="M20 4.4a10 10 0 0 1 0 15.2 10 10 0 0 1 0-15.2z" fill="#ff5f00" />
      </svg>
    )
  }
  return <CreditCard aria-hidden="true" className={className} />
}

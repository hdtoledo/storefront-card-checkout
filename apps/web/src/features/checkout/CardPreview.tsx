import { Nfc } from 'lucide-react'
import { BrandMark } from '../../components/ui/BrandMark'
import { cn } from '../../lib/cn'
import { detectBrand, digitsOnly } from '../../lib/card'

interface CardPreviewProps {
  number: string
  holder: string
  expiry: string
}

const THEME = {
  visa: 'from-[#14213d] to-[#1f3a6e]',
  mastercard: 'from-[#2a1a14] to-[#5a2a16]',
  unknown: 'from-ink to-[#2b323d]',
} as const

/** La tarjeta se dibuja mientras se escribe: da confianza de que se está leyendo bien el número. */
export function CardPreview({ number, holder, expiry }: CardPreviewProps) {
  const brand = detectBrand(number)
  const digits = digitsOnly(number).padEnd(16, '•').slice(0, 16)
  const groups = digits.match(/.{4}/g) ?? []

  return (
    <div
      role="img"
      aria-label={`Vista previa de la tarjeta${brand === 'unknown' ? '' : ` ${brand}`}`}
      className={cn(
        // Compacta en móvil (deja espacio a los campos) y a tamaño de tarjeta real desde sm.
        'relative aspect-[1.9/1] w-full max-w-[15.5rem] select-none overflow-hidden rounded-2xl bg-gradient-to-br p-4 text-white shadow-lg sm:aspect-[1.586/1] sm:max-w-sm sm:p-5',
        'transition-colors duration-300 motion-reduce:transition-none',
        THEME[brand],
      )}
    >
      <div className="flex items-start justify-between">
        <Nfc aria-hidden="true" className="size-6 text-white/70" />
        <span className="text-white">
          <BrandMark brand={brand} className="h-7 w-auto" />
        </span>
      </div>

      <p className="tabular absolute inset-x-4 top-[44%] flex justify-between font-mono text-[0.95rem] tracking-wider sm:inset-x-5 sm:top-[46%] sm:text-xl sm:tracking-widest">
        {groups.map((group, index) => (
          <span key={index}>{group}</span>
        ))}
      </p>

      <div className="absolute inset-x-4 bottom-3 flex items-end justify-between gap-3 text-[0.65rem] uppercase tracking-wider sm:inset-x-5 sm:bottom-4 sm:text-xs">
        <div className="min-w-0">
          <p className="text-[0.6rem] text-white/60">Titular</p>
          <p className="truncate font-semibold">{holder.trim() || 'Nombre Apellido'}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[0.6rem] text-white/60">Vence</p>
          <p className="tabular font-semibold">{expiry || 'MM/AA'}</p>
        </div>
      </div>
    </div>
  )
}

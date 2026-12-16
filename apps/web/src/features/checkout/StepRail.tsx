import { Check } from 'lucide-react'
import { cn } from '../../lib/cn'
import type { Step } from './checkoutSlice'

const STEPS: Array<{ id: Step; label: string }> = [
  { id: 'catalog', label: 'Producto' },
  { id: 'details', label: 'Pago' },
  { id: 'summary', label: 'Resumen' },
  { id: 'result', label: 'Resultado' },
]

/** Riel del flujo: producto → pago → resumen → resultado (y de ahí, de vuelta al producto). */
export function StepRail({ step }: { step: Step }) {
  const current = STEPS.findIndex((item) => item.id === step)

  return (
    <nav aria-label="Progreso de la compra">
      <ol className="flex items-center gap-1.5 sm:gap-3">
        {STEPS.map((item, index) => {
          const done = index < current
          const active = index === current
          return (
            <li
              key={item.id}
              aria-current={active ? 'step' : undefined}
              className="flex min-w-0 flex-1 flex-col gap-1.5"
            >
              <span
                className={cn(
                  'h-1 rounded-full transition-colors duration-300 motion-reduce:transition-none',
                  done || active ? 'bg-brand' : 'bg-ink/15',
                )}
              />
              <span
                className={cn(
                  'flex items-center gap-1 truncate text-xs font-semibold',
                  active ? 'text-ink' : done ? 'text-brand-strong' : 'text-ink-soft',
                )}
              >
                {done ? <Check aria-hidden="true" className="size-3 shrink-0" /> : <span aria-hidden="true">{index + 1}</span>}
                <span className="truncate">{item.label}</span>
              </span>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

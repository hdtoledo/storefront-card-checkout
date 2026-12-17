import { cn } from '../../lib/cn'

/** Primitiva: cada componente compone su propio skeleton con la misma geometría que el real. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-md bg-ink/10 motion-reduce:animate-none', className)}
    />
  )
}

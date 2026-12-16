import { Loader2 } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '../../lib/cn'

type Variant = 'primary' | 'secondary' | 'ghost'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  loading?: boolean
  icon?: ReactNode
}

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-strong disabled:bg-ink/25 disabled:text-white/90',
  secondary:
    'border border-line bg-surface text-ink hover:border-ink/40 disabled:text-ink/40 disabled:hover:border-line',
  ghost: 'text-ink-soft hover:bg-ink/5 hover:text-ink disabled:text-ink/40',
}

export function Button({
  variant = 'primary',
  loading = false,
  icon,
  disabled,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-base font-semibold',
        'transition-colors duration-200 ease-in-out motion-reduce:transition-none',
        // En carga el texto debe seguir legible (AA): se mantiene el verde, no el gris de "deshabilitado".
        variant === 'primary' && loading ? 'bg-brand/90 text-white' : VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 aria-hidden="true" className="size-5 animate-spin motion-reduce:animate-none" /> : icon}
      {children}
    </button>
  )
}

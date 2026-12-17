import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { cn } from '../../lib/cn'

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string
  error?: string
  /** Contenido a la derecha dentro del campo (p. ej. la marca de la tarjeta). */
  adornment?: ReactNode
}

export function Field({ label, error, adornment, className, ...input }: FieldProps) {
  const id = useId()
  const errorId = `${id}-error`

  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="block text-sm font-semibold text-ink">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={cn(
            'h-12 w-full rounded-xl border bg-surface px-3.5 text-ink placeholder:text-ink-soft/80',
            'transition-colors duration-200 motion-reduce:transition-none',
            adornment ? 'pr-14' : '',
            error ? 'border-danger' : 'border-line hover:border-ink/40',
          )}
          {...input}
        />
        {adornment && (
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-ink">
            {adornment}
          </span>
        )}
      </div>
      {error && (
        <p id={errorId} className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  )
}

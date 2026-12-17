import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'

interface ModalProps {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  /** Bloquea el cierre (p. ej. mientras se procesa un pago). */
  dismissible?: boolean
}

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

/**
 * Elemento que abrió el flujo. Se conserva entre modales consecutivos (tarjeta → resumen): el segundo
 * se monta cuando el foco ya está en <body>, y al cerrar hay que devolverlo al botón original.
 */
let opener: HTMLElement | null = null

/**
 * Capa frontal sobre un fondo difuminado (patrón "backdrop"): en móvil sube desde abajo como una
 * hoja; en pantallas grandes se centra. Maneja Esc, foco atrapado, restauración de foco y scroll.
 */
export function Modal({ title, onClose, children, footer, dismissible = true }: ModalProps) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  const dismissibleRef = useRef(dismissible)
  useEffect(() => {
    onCloseRef.current = onClose
    dismissibleRef.current = dismissible
  })

  useEffect(() => {
    const active = document.activeElement as HTMLElement | null
    if (active && active !== document.body) opener = active
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const panel = panelRef.current
    // El foco inicial va al primer campo (no al botón de cerrar); sin campos, al propio panel.
    // En pantallas táctiles no se enfoca un campo: abriría el teclado y taparía el botón de pago.
    const coarse = window.matchMedia('(pointer: coarse)').matches
    const first = coarse ? null : panel?.querySelector<HTMLElement>('input,select,textarea')
    ;(first ?? panel)?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && dismissibleRef.current) {
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab' || !panel) return
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (items.length === 0) return
      const firstItem = items[0] as HTMLElement
      const lastItem = items[items.length - 1] as HTMLElement
      if (event.shiftKey && document.activeElement === firstItem) {
        event.preventDefault()
        lastItem.focus()
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault()
        firstItem.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)

    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      opener?.focus?.()
    }
    // Una sola vez al montar: cambiar `dismissible` (p. ej. al procesar un pago) no debe mover el foco.
  }, [])

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center">
      <div
        aria-hidden="true"
        onClick={dismissible ? onClose : undefined}
        className="absolute inset-0 animate-[fade-in_200ms_ease-out] bg-ink/60 backdrop-blur-sm"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative flex max-h-[100dvh] w-full animate-[sheet-in_240ms_ease-out] flex-col rounded-t-3xl bg-surface shadow-2xl outline-none sm:max-h-[92dvh] sm:max-w-xl sm:rounded-3xl"
      >
        <header className="flex items-center justify-between gap-4 border-b border-line px-5 py-4">
          <h2 id={titleId} className="font-display text-xl font-bold tracking-tight">
            {title}
          </h2>
          {dismissible && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="grid size-11 place-items-center rounded-full text-ink-soft transition-colors duration-200 hover:bg-ink/5 hover:text-ink"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          )}
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer && (
          <footer className="border-t border-line bg-surface px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {footer}
          </footer>
        )}
      </div>
    </div>
  )
}

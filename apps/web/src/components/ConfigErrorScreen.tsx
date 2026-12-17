import { ServerCrash } from 'lucide-react'

/** La app no arranca con una configuración inválida: es preferible a pagar contra el entorno equivocado. */
export function ConfigErrorScreen() {
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <section
        role="alert"
        className="max-w-md space-y-4 rounded-3xl border border-line bg-surface p-8 text-center shadow-sm"
      >
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-danger-soft text-danger">
          <ServerCrash aria-hidden="true" className="size-7" />
        </span>
        <h1 className="font-display text-2xl font-extrabold tracking-tight">Tienda no disponible</h1>
        <p className="text-ink-soft">
          Estamos corrigiendo un problema de configuración. Por seguridad no podemos procesar pagos en
          este momento; inténtalo de nuevo en unos minutos.
        </p>
      </section>
    </main>
  )
}

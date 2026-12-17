import { Skeleton } from '../../components/ui/Skeleton'

/** Misma geometría que ResultView: icono, título, texto, cuatro filas de detalle, botón y contador. */
export function ResultSkeleton() {
  return (
    <section
      aria-busy="true"
      className="mx-auto w-full max-w-lg space-y-6 rounded-3xl border border-line bg-surface p-6 shadow-sm sm:p-8"
    >
      <h1 className="sr-only">Consultando el resultado de tu pago</h1>
      <div aria-hidden="true" className="flex flex-col items-center gap-4">
        <Skeleton className="size-16 rounded-full" />
        <div className="w-full space-y-2">
          {/* h-9 = alto de línea del título (text-3xl) */}
          <Skeleton className="mx-auto h-9 w-3/4" />
          <div className="flex min-h-[4.5rem] flex-col items-center justify-center gap-2.5">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-11/12" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        </div>
      </div>
      <div aria-hidden="true" className="space-y-2.5 rounded-2xl bg-paper p-4">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="flex h-5 items-center justify-between gap-6">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-36" />
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="space-y-2">
        <Skeleton className="h-12 w-full rounded-xl" />
        <div className="flex h-5 justify-center">
          <Skeleton className="h-4 w-3/5" />
        </div>
      </div>
    </section>
  )
}

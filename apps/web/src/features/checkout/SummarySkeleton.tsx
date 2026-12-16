import { Skeleton } from '../../components/ui/Skeleton'

/** Misma geometría que el resumen: fila de producto, tres líneas de montos y el total. */
export function SummarySkeleton() {
  return (
    <div className="space-y-5">
      {/* Fuera del bloque aria-hidden para que los lectores de pantalla sí lo anuncien. */}
      <span className="sr-only">Calculando el resumen</span>
      <div aria-hidden="true" className="space-y-5">
        <div className="flex items-center gap-4">
          <Skeleton className="h-[4.5rem] w-24 shrink-0 rounded-xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-3/5" />
            <Skeleton className="h-3.5 w-2/5" />
          </div>
        </div>
        <div className="space-y-2.5">
          {[0, 1, 2].map((row) => (
            // Alto de la línea real (text-[0.95rem] con interlineado 1,5).
            <div key={row} className="flex h-[1.425rem] items-center justify-between">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
          <div className="flex items-center justify-between border-t border-line pt-3">
            <Skeleton className="h-6 w-16" />
            <Skeleton className="h-8 w-32" />
          </div>
        </div>
      </div>
    </div>
  )
}

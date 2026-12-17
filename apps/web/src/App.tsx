import { Cable } from 'lucide-react'
import { useEffect } from 'react'
import { Toaster } from 'sonner'
import { useAppDispatch, useAppSelector } from './app/hooks'
import { fetchProducts } from './features/catalog/catalogSlice'
import { ProductGrid } from './features/catalog/ProductGrid'
import { CheckoutModal } from './features/checkout/CheckoutModal'
import { ResultView } from './features/checkout/ResultView'
import { StepRail } from './features/checkout/StepRail'
import { SummarySheet } from './features/checkout/SummarySheet'

export default function App() {
  const dispatch = useAppDispatch()
  const step = useAppSelector((state) => state.checkout.step)

  // Al abrir y al volver a la tienda se pide el catálogo: así el stock mostrado es el real.
  useEffect(() => {
    if (step !== 'catalog') return
    const request = dispatch(fetchProducts())
    return () => request.abort()
  }, [dispatch, step])

  // Recuperación tras recargar en medio del flujo: el catálogo de fondo debe existir.
  useEffect(() => {
    if (step === 'details' || step === 'summary') {
      const request = dispatch(fetchProducts())
      return () => request.abort()
    }
  }, [dispatch, step])

  // Con una capa modal abierta, el fondo no debe ser navegable ni leído por lectores de pantalla.
  const modalOpen = step === 'details' || step === 'summary'

  return (
    <div className="min-h-dvh">
      {/* Sticky solo desde sm: en móvil la cabecera (marca + riel) ocuparía ~14 % de la pantalla. */}
      <header
        inert={modalOpen}
        className="z-30 border-b border-line bg-paper/90 backdrop-blur sm:sticky sm:top-0"
      >
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-6">
          <a href="/" className="flex min-h-11 items-center gap-2 font-display text-xl font-extrabold tracking-tight">
            <span className="grid size-8 place-items-center rounded-lg bg-ink text-paper">
              <Cable aria-hidden="true" className="size-4" />
            </span>
            Nodo
          </a>
          <div className="sm:w-[26rem]">
            <StepRail step={step} />
          </div>
        </div>
      </header>

      <main inert={modalOpen} className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        {step === 'result' ? (
          <ResultView />
        ) : (
          <>
            <div className="mb-8 max-w-xl space-y-2">
              <h1 className="font-display text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
                Periféricos para tu escritorio
              </h1>
              <p className="text-ink-soft">
                Elige, paga con tarjeta y lo recibes en casa. Sin cuentas ni registros.
              </p>
            </div>
            <ProductGrid />
          </>
        )}
      </main>

      {step === 'details' && <CheckoutModal />}
      {step === 'summary' && <SummarySheet />}

      <Toaster position="top-center" closeButton toastOptions={{ classNames: { toast: 'font-sans' } }} />
    </div>
  )
}

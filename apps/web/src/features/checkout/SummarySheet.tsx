import { LockKeyhole, MapPin, Pencil, RefreshCw } from 'lucide-react'
import { useEffect } from 'react'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { BrandMark } from '../../components/ui/BrandMark'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { messageFor } from '../../lib/errors'
import { smallImage } from '../../lib/images'
import { formatCop } from '../../lib/money'
import type { Quote } from '../../lib/schemas'
import { checkoutReset, detailsEditRequested, fetchQuote, submitPayment } from './checkoutSlice'
import { SummarySkeleton } from './SummarySkeleton'

/** Paso 3: resumen en una capa frontal sobre la tienda (backdrop). Los montos los calcula el servidor. */
export function SummarySheet() {
  const dispatch = useAppDispatch()
  const { selection, quote, card, customer, delivery, payment } = useAppSelector((state) => state.checkout)
  const processing = payment.status === 'processing'

  useEffect(() => {
    if (!selection) return
    const request = dispatch(fetchQuote(selection))
    return () => request.abort() // una respuesta tardía nunca pisa una más reciente
  }, [dispatch, selection])

  const retry = () => selection && dispatch(fetchQuote(selection))

  return (
    <Modal
      title="Resumen del pago"
      onClose={() => dispatch(checkoutReset())}
      dismissible={!processing}
      footer={
        <div className="space-y-2">
          <Button
            className="w-full"
            loading={processing}
            disabled={quote.status !== 'success'}
            icon={<LockKeyhole aria-hidden="true" className="size-5" />}
            onClick={() => dispatch(submitPayment())}
          >
            {processing
              ? 'Procesando pago…'
              : quote.status === 'success'
                ? `Pagar ${formatCop(quote.data.amounts.totalCents)}`
                : 'Pagar'}
          </Button>
          <Button
            variant="ghost"
            className="w-full"
            disabled={processing}
            icon={<Pencil aria-hidden="true" className="size-4" />}
            onClick={() => dispatch(detailsEditRequested())}
          >
            Editar tarjeta o entrega
          </Button>
        </div>
      }
    >
      <div aria-busy={quote.status === 'loading' || processing} className="space-y-6">
        {quote.status === 'loading' || quote.status === 'idle' ? (
          <SummarySkeleton />
        ) : quote.status === 'error' ? (
          <div role="alert" className="space-y-3 rounded-2xl bg-danger-soft p-5 text-danger">
            <p className="font-semibold">{messageFor(quote.code)}</p>
            <Button
              variant="secondary"
              icon={<RefreshCw aria-hidden="true" className="size-4" />}
              onClick={retry}
            >
              Reintentar
            </Button>
          </div>
        ) : (
          <QuoteDetails quote={quote.data} />
        )}

        {card && (
          <section aria-label="Método de pago" className="flex items-center gap-3 rounded-2xl border border-line p-4">
            <BrandMark brand={card.brand} className="h-6 w-auto" />
            <p className="text-sm">
              <span className="font-semibold">Tarjeta terminada en {card.lastFour}</span>
            </p>
          </section>
        )}

        {customer && delivery && (
          <section aria-label="Entrega" className="flex items-start gap-3 rounded-2xl border border-line p-4">
            <MapPin aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-brand" />
            <p className="text-sm leading-snug">
              <span className="font-semibold">{customer.fullName}</span>
              <br />
              {delivery.address}, {delivery.city}, {delivery.region}
            </p>
          </section>
        )}
      </div>
    </Modal>
  )
}

function QuoteDetails({ quote }: { quote: Quote }) {
  const { product, quantity, amounts } = quote
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        <img
          src={smallImage(product.imageUrl)}
          alt=""
          width={96}
          height={72}
          className="h-[4.5rem] w-24 shrink-0 rounded-xl bg-paper object-cover"
        />
        <div className="min-w-0">
          <p className="font-display text-lg font-bold leading-tight">{product.name}</p>
          <p className="tabular text-sm text-ink-soft">
            {quantity} × {formatCop(product.priceCents)}
          </p>
        </div>
      </div>

      <dl className="space-y-2.5 text-[0.95rem]">
        <Line label="Producto" cents={amounts.productAmountCents} />
        <Line label="Tarifa de servicio" cents={amounts.baseFeeCents} />
        <Line label="Envío" cents={amounts.deliveryFeeCents} />
        <div className="flex items-baseline justify-between border-t border-line pt-3">
          <dt className="font-display text-lg font-bold">Total</dt>
          <dd className="tabular font-display text-2xl font-extrabold tracking-tight">
            {formatCop(amounts.totalCents)}
          </dd>
        </div>
      </dl>
    </div>
  )
}

function Line({ label, cents }: { label: string; cents: number }) {
  return (
    <div className="flex items-baseline justify-between">
      <dt className="text-ink-soft">{label}</dt>
      <dd className="tabular font-semibold">{formatCop(cents)}</dd>
    </div>
  )
}

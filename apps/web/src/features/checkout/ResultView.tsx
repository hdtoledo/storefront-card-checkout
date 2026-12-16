import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  Store,
  XCircle,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { Button } from '../../components/ui/Button'
import { formatCop } from '../../lib/money'
import type { TransactionStatus, TransactionView } from '../../lib/schemas'
import { checkoutReset, refreshTransaction } from './checkoutSlice'
import { ResultSkeleton } from './ResultSkeleton'

const REDIRECT_SECONDS = 12
const POLL_INTERVAL_MS = 2000
const MAX_POLLS = 20

interface Tone {
  icon: LucideIcon
  badge: string
  title: string
  body: (transaction: TransactionView) => string
}

const TONES: Record<TransactionStatus, Tone> = {
  APPROVED: {
    icon: CheckCircle2,
    badge: 'bg-brand-soft text-brand',
    title: '¡Pago aprobado!',
    body: (t) => `Tu ${t.product.name} va en camino a ${t.delivery.city}. Guarda la referencia para cualquier consulta.`,
  },
  DECLINED: {
    icon: XCircle,
    badge: 'bg-danger-soft text-danger',
    title: 'Pago rechazado',
    body: () => 'Tu banco no aprobó la transacción. No se hizo ningún cobro; puedes intentarlo con otra tarjeta.',
  },
  ERROR: {
    icon: AlertTriangle,
    badge: 'bg-warn-soft text-warn',
    title: 'No pudimos completar el pago',
    body: () => 'Ocurrió un problema al procesar el pago. No se hizo ningún cobro; inténtalo de nuevo.',
  },
  PENDING: {
    icon: Clock,
    badge: 'bg-warn-soft text-warn',
    title: 'Confirmando tu pago…',
    body: () => 'Estamos esperando la respuesta del banco. Esta pantalla se actualiza sola.',
  },
}

/** Paso 4: resultado real de la transacción y regreso a la tienda con el inventario actualizado. */
export function ResultView() {
  const dispatch = useAppDispatch()
  const transactionId = useAppSelector((state) => state.checkout.transactionId)
  const transaction = useAppSelector((state) => state.checkout.transaction)
  const status = transaction?.status
  const [seconds, setSeconds] = useState(REDIRECT_SECONDS)
  // Se agotaron las consultas automáticas sin respuesta definitiva.
  const [exhausted, setExhausted] = useState(false)
  const [round, setRound] = useState(0)
  const headingRef = useRef<HTMLHeadingElement>(null)

  const backToStore = () => dispatch(checkoutReset())
  const retry = () => {
    setExhausted(false)
    setRound((current) => current + 1)
  }

  // El botón que tenía el foco desaparece al cambiar de pantalla: el foco pasa al título del
  // resultado (y se repite si el estado cambia, p. ej. de PENDING a APPROVED).
  useEffect(() => {
    headingRef.current?.focus()
  }, [status])

  // Recuperación tras recargar: si no hay datos o sigue PENDING, se consulta el estado real.
  useEffect(() => {
    if (!transactionId || (status && status !== 'PENDING')) return
    let polls = 0
    let inflight: { abort: () => void } | undefined
    const request = () => {
      inflight?.abort() // una respuesta vieja nunca pisa a una más reciente
      inflight = dispatch(refreshTransaction(transactionId))
    }
    request()
    const timer = setInterval(() => {
      polls += 1
      if (polls >= MAX_POLLS) {
        clearInterval(timer)
        setExhausted(true)
        return
      }
      request()
    }, POLL_INTERVAL_MS)
    return () => {
      clearInterval(timer)
      inflight?.abort()
    }
  }, [dispatch, transactionId, status, round])

  // Regreso automático a la tienda cuando el resultado ya es definitivo.
  useEffect(() => {
    if (!status || status === 'PENDING') return
    const timer = setInterval(() => {
      setSeconds((current) => {
        if (current <= 1) {
          clearInterval(timer)
          dispatch(checkoutReset())
          return 0
        }
        return current - 1
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [dispatch, status])

  if (!transaction) {
    // Nunca se pudo consultar: salida explícita, no un skeleton eterno.
    if (exhausted) {
      return (
        <section className="mx-auto w-full max-w-lg space-y-6 rounded-3xl border border-line bg-surface p-6 text-center shadow-sm sm:p-8">
          <span className="mx-auto grid size-16 place-items-center rounded-full bg-warn-soft text-warn">
            <AlertTriangle aria-hidden="true" className="size-8" />
          </span>
          <div className="space-y-2">
            <h1 ref={headingRef} tabIndex={-1} className="font-display text-3xl font-extrabold tracking-tight outline-none">
              No pudimos consultar tu pago
            </h1>
            <p role="status" className="text-ink-soft">
              Puede que sí se haya procesado. No vuelvas a pagar todavía: reintenta la consulta en un momento.
            </p>
          </div>
          <div className="space-y-2">
            <Button className="w-full" icon={<RefreshCw aria-hidden="true" className="size-5" />} onClick={retry}>
              Consultar de nuevo
            </Button>
            <Button variant="secondary" className="w-full" onClick={backToStore}>
              Volver a la tienda
            </Button>
          </div>
        </section>
      )
    }
    return <ResultSkeleton />
  }

  const tone = TONES[transaction.status]
  const Icon = tone.icon
  const pending = transaction.status === 'PENDING'

  return (
    <section
      aria-busy={pending && !exhausted}
      className="mx-auto w-full max-w-lg space-y-6 rounded-3xl border border-line bg-surface p-6 shadow-sm sm:p-8"
    >
      <div className="flex flex-col items-center gap-4 text-center">
        <span className={`grid size-16 place-items-center rounded-full ${tone.badge}`}>
          <Icon
            aria-hidden="true"
            className={`size-8 ${pending && !exhausted ? 'animate-pulse motion-reduce:animate-none' : ''}`}
          />
        </span>
        <div className="space-y-2">
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="font-display text-3xl font-extrabold tracking-tight outline-none"
          >
            {tone.title}
          </h1>
          <p role="status" className="text-ink-soft">
            {pending && exhausted
              ? 'Todavía no tenemos la respuesta del banco. Guarda tu referencia y no vuelvas a pagar hasta confirmarlo.'
              : tone.body(transaction)}
          </p>
        </div>
      </div>

      <dl className="space-y-2.5 rounded-2xl bg-paper p-4 text-sm">
        <Row label="Referencia" value={transaction.reference} mono />
        <Row label="Producto" value={`${transaction.quantity} × ${transaction.product.name}`} />
        <Row label="Total" value={formatCop(transaction.amounts.totalCents)} strong />
        <Row
          label="Entrega"
          value={`${transaction.delivery.address}, ${transaction.delivery.city}`}
        />
      </dl>

      <div className="space-y-2">
        {pending && exhausted && (
          <Button className="w-full" icon={<RefreshCw aria-hidden="true" className="size-5" />} onClick={retry}>
            Consultar de nuevo
          </Button>
        )}
        <Button
          className="w-full"
          variant={pending ? 'secondary' : 'primary'}
          icon={<Store aria-hidden="true" className="size-5" />}
          onClick={backToStore}
        >
          Volver a la tienda
        </Button>
        {!pending && (
          <p className="text-center text-sm text-ink-soft">
            Volvemos a la tienda en {seconds} s con el inventario actualizado.
          </p>
        )}
      </div>
    </section>
  )
}

function Row({ label, value, strong = false, mono = false }: { label: string; value: string; strong?: boolean; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="shrink-0 text-ink-soft">{label}</dt>
      <dd
        className={`min-w-0 break-words text-right ${strong ? 'tabular font-display text-lg font-extrabold' : 'font-semibold'} ${mono ? 'font-mono text-xs' : ''}`}
      >
        {value}
      </dd>
    </div>
  )
}

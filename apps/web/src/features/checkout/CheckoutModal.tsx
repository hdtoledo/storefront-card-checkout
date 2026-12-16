import { ArrowRight, Lock } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { BrandMark } from '../../components/ui/BrandMark'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { detectBrand, formatCardNumber, formatExpiry, digitsOnly } from '../../lib/card'
import { codeOf, isAbort, messageFor } from '../../lib/errors'
import { tokenizeCard } from '../../lib/gateway'
import { CardPreview } from './CardPreview'
import { checkoutReset, detailsSubmitted } from './checkoutSlice'
import { cleanPhone, emptyDetails, validateDetails, type DetailsValues } from './validation'

/** Paso 2: tarjeta y datos de entrega. La tarjeta solo existe aquí, en memoria del componente. */
export function CheckoutModal() {
  const dispatch = useAppDispatch()
  const customer = useAppSelector((state) => state.checkout.customer)
  const delivery = useAppSelector((state) => state.checkout.delivery)

  // Se precargan los datos del comprador (si existen); la tarjeta siempre se pide de nuevo.
  const [values, setValues] = useState<DetailsValues>({
    ...emptyDetails,
    fullName: customer?.fullName ?? '',
    email: customer?.email ?? '',
    phone: customer?.phone ?? '',
    address: delivery?.address ?? '',
    city: delivery?.city ?? '',
    region: delivery?.region ?? '',
  })
  const [submitted, setSubmitted] = useState(false)
  const [touched, setTouched] = useState<Partial<Record<keyof DetailsValues, boolean>>>({})
  const [submitting, setSubmitting] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  const errors = validateDetails(values)
  const visibleError = (field: keyof DetailsValues): string | undefined =>
    submitted || touched[field] ? errors[field] : undefined

  const bind = (field: keyof DetailsValues, format?: (raw: string) => string) => ({
    value: values[field],
    error: visibleError(field),
    onChange: (event: { target: { value: string } }) =>
      setValues((current) => ({
        ...current,
        [field]: format ? format(event.target.value) : event.target.value,
      })),
    onBlur: () => setTouched((current) => ({ ...current, [field]: true })),
  })

  const brand = detectBrand(values.number)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setSubmitted(true)
    if (Object.keys(errors).length > 0) {
      toast.error('Revisa los campos marcados.')
      // El formulario tiene scroll: se lleva el foco al primer campo con error para que sea visible.
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      )
      return
    }

    setSubmitting(true)
    try {
      const card = await tokenizeCard({
        number: values.number,
        holder: values.holder,
        expiry: values.expiry,
        cvc: values.cvc,
      })
      dispatch(
        detailsSubmitted({
          customer: {
            fullName: values.fullName.trim(),
            email: values.email.trim().toLowerCase(),
            phone: cleanPhone(values.phone),
          },
          delivery: {
            address: values.address.trim(),
            city: values.city.trim(),
            region: values.region.trim(),
          },
          card: { ...card, tokenizedAt: Date.now() },
        }),
      )
    } catch (error) {
      if (!isAbort(error)) toast.error(messageFor(codeOf(error)))
      setSubmitting(false)
    }
  }

  return (
    <Modal
      title="Pago con tarjeta"
      onClose={() => dispatch(checkoutReset())}
      dismissible={!submitting}
      footer={
        <div className="space-y-3">
          <Button
            type="submit"
            form="checkout-form"
            loading={submitting}
            className="w-full"
            icon={<ArrowRight aria-hidden="true" className="size-5" />}
          >
            {submitting ? 'Verificando tarjeta…' : 'Continuar al resumen'}
          </Button>
          <p className="flex items-center justify-center gap-1.5 text-xs text-ink-soft">
            <Lock aria-hidden="true" className="size-3.5" />
            La tarjeta va directo al procesador de pagos.
          </p>
        </div>
      }
    >
      <form id="checkout-form" ref={formRef} onSubmit={onSubmit} noValidate className="space-y-7">
        <div className="flex justify-center">
          <CardPreview number={values.number} holder={values.holder} expiry={values.expiry} />
        </div>

        <fieldset className="space-y-4">
          <legend className="mb-1 font-display text-base font-bold">Tarjeta</legend>
          <Field
            label="Número de tarjeta"
            inputMode="numeric"
            autoComplete="cc-number"
            placeholder="4242 4242 4242 4242"
            adornment={<BrandMark brand={brand} className="h-6 w-auto" />}
            {...bind('number', formatCardNumber)}
          />
          <Field
            label="Nombre en la tarjeta"
            autoComplete="cc-name"
            placeholder="Ana Pérez"
            {...bind('holder')}
          />
          <div className="grid grid-cols-2 gap-4">
            <Field
              label="Vence (MM/AA)"
              inputMode="numeric"
              autoComplete="cc-exp"
              placeholder="12/30"
              {...bind('expiry', formatExpiry)}
            />
            <Field
              label="Código (CVC)"
              inputMode="numeric"
              autoComplete="cc-csc"
              placeholder="123"
              maxLength={3}
              {...bind('cvc', (raw) => digitsOnly(raw).slice(0, 3))}
            />
          </div>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="mb-1 font-display text-base font-bold">Entrega</legend>
          <Field label="Nombre completo" autoComplete="name" placeholder="Ana Pérez Gómez" {...bind('fullName')} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Correo"
              type="email"
              autoComplete="email"
              placeholder="ana@correo.com"
              {...bind('email')}
            />
            <Field
              label="Teléfono"
              type="tel"
              autoComplete="tel"
              placeholder="300 123 4567"
              {...bind('phone')}
            />
          </div>
          <Field
            label="Dirección"
            autoComplete="street-address"
            placeholder="Calle 10 # 20-30, apto 501"
            {...bind('address')}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Ciudad" autoComplete="address-level2" placeholder="Medellín" {...bind('city')} />
            <Field
              label="Departamento"
              autoComplete="address-level1"
              placeholder="Antioquia"
              {...bind('region')}
            />
          </div>
        </fieldset>
      </form>
    </Modal>
  )
}

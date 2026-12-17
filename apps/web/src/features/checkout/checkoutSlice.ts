import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { api } from '../../lib/api'
import type { CardBrand } from '../../lib/card'
import { codeOf, isAbort, notifyError } from '../../lib/errors'
import type { Quote, TransactionView } from '../../lib/schemas'
import { CARD_TOKEN_TTL_MS, type PersistedCheckout } from '../../lib/storage'

export type Step = 'catalog' | 'details' | 'summary' | 'result'

export interface Customer {
  fullName: string
  email: string
  phone: string
}
export interface DeliveryAddress {
  address: string
  city: string
  region: string
}
/** Solo el token y datos para mostrar: el número y el CVC jamás entran al estado. */
export interface StoredCard {
  token: string
  brand: CardBrand
  lastFour: string
  tokenizedAt: number
}

export type QuoteState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; code: string }
  | { status: 'success'; data: Quote }

export type PaymentState =
  | { status: 'idle' }
  | { status: 'processing' }
  | { status: 'error'; code: string }

/**
 * Errores tras los que se SABE que no hubo cobro. Cualquier otro (timeout, 5xx, sin red) es
 * incierto: si ya existe la transacción se pasa a conciliarla en vez de permitir otra compra.
 */
const DEFINITIVE_ERRORS = new Set([
  'PAYMENT_DATA_REJECTED',
  'OUT_OF_STOCK',
  'PRODUCT_NOT_FOUND',
  'VALIDATION_ERROR',
  'INCOMPLETE_CHECKOUT',
  'CARD_EXPIRED',
])

export interface CheckoutState {
  /** Último fallo al consultar el resultado (no persistido); la vista ofrece reintentar. */
  resultError: string | null
  step: Step
  selection: { productId: string; quantity: number } | null
  customer: Customer | null
  delivery: DeliveryAddress | null
  card: StoredCard | null
  idempotencyKey: string | null
  transactionId: string | null
  transaction: TransactionView | null
  quote: QuoteState
  payment: PaymentState
}

export const initialCheckoutState: CheckoutState = {
  resultError: null,
  step: 'catalog',
  selection: null,
  customer: null,
  delivery: null,
  card: null,
  idempotencyKey: null,
  transactionId: null,
  transaction: null,
  quote: { status: 'idle' },
  payment: { status: 'idle' },
}

/** Estado inicial a partir del progreso guardado (ya validado y normalizado por `loadPersisted`). */
export function stateFromPersisted(persisted: PersistedCheckout | null): CheckoutState {
  if (!persisted) return initialCheckoutState
  const { version: _version, ...saved } = persisted
  return { ...initialCheckoutState, ...saved }
}

export function toPersisted(state: CheckoutState): PersistedCheckout {
  return {
    version: 1,
    step: state.step,
    selection: state.selection,
    customer: state.customer,
    delivery: state.delivery,
    card: state.card,
    idempotencyKey: state.idempotencyKey,
    transactionId: state.transactionId,
  }
}

interface ThunkConfig {
  state: { checkout: CheckoutState }
  rejectValue: string
}

export const fetchQuote = createAsyncThunk<Quote, { productId: string; quantity: number }, ThunkConfig>(
  'checkout/fetchQuote',
  async ({ productId, quantity }, { signal, rejectWithValue }) => {
    try {
      return await api.getQuote(productId, quantity, signal)
    } catch (error) {
      if (isAbort(error)) return rejectWithValue('ABORTED')
      const code = codeOf(error)
      notifyError(code)
      return rejectWithValue(code)
    }
  },
)

/**
 * Crea la transacción PENDING y paga. Reintentable: la clave de idempotencia se conserva, así que
 * repetir la acción (doble clic, recarga a mitad) devuelve la misma transacción y nunca cobra dos veces.
 */
export const submitPayment = createAsyncThunk<TransactionView, void, ThunkConfig>(
  'checkout/submitPayment',
  async (_arg, { getState, dispatch, signal, rejectWithValue }) => {
    const { selection, customer, delivery, card, idempotencyKey } = getState().checkout
    if (!selection || !customer || !delivery || !card) return rejectWithValue('INCOMPLETE_CHECKOUT')
    // El token caduca en la pasarela: enviarlo vencido daría un "rechazo" engañoso.
    if (Date.now() - card.tokenizedAt > CARD_TOKEN_TTL_MS) {
      notifyError('CARD_EXPIRED')
      return rejectWithValue('CARD_EXPIRED')
    }

    const key = idempotencyKey ?? crypto.randomUUID()
    dispatch(idempotencyKeySet(key))
    let created = false
    try {
      const transaction = await api.createTransaction(
        {
          productId: selection.productId,
          quantity: selection.quantity,
          customer,
          delivery: { ...delivery, phone: customer.phone },
        },
        key,
        signal,
      )
      created = true
      dispatch(transactionCreated(transaction))
      return await api.payTransaction(transaction.id, card.token, 1, signal)
    } catch (error) {
      if (isAbort(error)) return rejectWithValue('ABORTED')
      const code = codeOf(error)
      // Con la transacción ya creada, un error incierto lleva a "Confirmando tu pago…": un toast de
      // error de red ahí contradiría a la pantalla.
      if (!(created && !DEFINITIVE_ERRORS.has(code))) notifyError(code)
      return rejectWithValue(code)
    }
  },
  {
    // Defensa en profundidad contra el doble envío (además del botón deshabilitado).
    condition: (_arg, { getState }) => getState().checkout.payment.status !== 'processing',
  },
)

/** Consulta el estado real (la API lo reconcilia con la pasarela si sigue PENDING). */
export const refreshTransaction = createAsyncThunk<TransactionView, string, ThunkConfig>(
  'checkout/refreshTransaction',
  async (transactionId, { signal, rejectWithValue }) => {
    try {
      return await api.getTransaction(transactionId, signal)
    } catch (error) {
      if (isAbort(error)) return rejectWithValue('ABORTED')
      return rejectWithValue(codeOf(error))
    }
  },
)

const checkoutSlice = createSlice({
  name: 'checkout',
  initialState: initialCheckoutState,
  reducers: {
    productSelected(state, action: PayloadAction<{ productId: string; quantity: number }>) {
      return {
        ...initialCheckoutState,
        step: 'details',
        selection: action.payload,
        // Se conservan los datos del comprador para no volver a pedirlos.
        customer: state.customer,
        delivery: state.delivery,
      }
    },
    detailsSubmitted(
      state,
      action: PayloadAction<{ customer: Customer; delivery: DeliveryAddress; card: StoredCard }>,
    ) {
      // Datos nuevos => compra nueva: la clave y la transacción anteriores ya no aplican.
      state.customer = action.payload.customer
      state.delivery = action.payload.delivery
      state.card = action.payload.card
      state.idempotencyKey = null
      state.transactionId = null
      state.transaction = null
      state.quote = { status: 'idle' }
      state.payment = { status: 'idle' }
      state.step = 'summary'
    },
    detailsEditRequested(state) {
      // Con una transacción ya creada no se puede cambiar la tarjeta: eso abriría una compra nueva
      // mientras la anterior podría estar cobrada. Se resuelve primero desde la pantalla de resultado.
      if (state.transactionId) return
      state.step = 'details'
    },
    idempotencyKeySet(state, action: PayloadAction<string>) {
      state.idempotencyKey = action.payload
    },
    transactionCreated(state, action: PayloadAction<TransactionView>) {
      state.transactionId = action.payload.id
      state.transaction = action.payload
    },
    checkoutReset: () => initialCheckoutState,
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchQuote.pending, (state) => {
        state.quote = { status: 'loading' }
      })
      .addCase(fetchQuote.fulfilled, (state, action) => {
        state.quote = { status: 'success', data: action.payload }
      })
      .addCase(fetchQuote.rejected, (state, action) => {
        if (action.payload === 'ABORTED') return
        state.quote = { status: 'error', code: action.payload ?? 'UNKNOWN_ERROR' }
      })
      .addCase(submitPayment.pending, (state) => {
        state.payment = { status: 'processing' }
      })
      .addCase(submitPayment.fulfilled, (state, action) => {
        state.transaction = action.payload
        state.transactionId = action.payload.id
        state.payment = { status: 'idle' }
        state.step = 'result'
      })
      .addCase(submitPayment.rejected, (state, action) => {
        if (action.meta.condition) return // rechazado por `condition`: ya hay un pago en curso
        const code = action.payload ?? 'UNKNOWN_ERROR'
        if (code === 'OUT_OF_STOCK' || code === 'PRODUCT_NOT_FOUND') {
          // El producto ya no se puede comprar: se vuelve a la tienda (con el inventario al día).
          return initialCheckoutState
        }
        if (code === 'ABORTED') {
          state.payment = { status: 'idle' }
          return
        }
        state.payment = { status: 'error', code }

        if (code === 'PAYMENT_DATA_REJECTED' || code === 'CARD_EXPIRED') {
          // Los datos de la tarjeta no sirven (el banco los rechazó o el token caducó): se pide otra.
          state.step = 'details'
          state.card = null
          state.idempotencyKey = null
          state.transactionId = null
          state.transaction = null
        } else if (state.transactionId && !DEFINITIVE_ERRORS.has(code)) {
          // Resultado incierto con la transacción ya creada: puede haberse cobrado. Se concilia en la
          // pantalla de resultado en vez de dejar al usuario reintentar con otra tarjeta.
          state.step = 'result'
        }
      })
      .addCase(refreshTransaction.fulfilled, (state, action) => {
        const incoming = action.payload
        if (state.transactionId && incoming.id !== state.transactionId) return // respuesta de otra compra
        // Una respuesta tardía "PENDING" nunca pisa un resultado ya definitivo.
        if (state.transaction && state.transaction.status !== 'PENDING' && incoming.status === 'PENDING') return
        state.transaction = incoming
        state.resultError = null
      })
      .addCase(refreshTransaction.rejected, (state, action) => {
        const code = action.payload
        if (code === 'ABORTED') return
        // El id guardado no existe o no es válido (p. ej. almacenamiento manipulado): vuelta a la tienda.
        if (code === 'TRANSACTION_NOT_FOUND' || code === 'VALIDATION_ERROR') return initialCheckoutState
        state.resultError = code ?? 'UNKNOWN_ERROR'
      })
  },
})

export const {
  productSelected,
  detailsSubmitted,
  detailsEditRequested,
  idempotencyKeySet,
  transactionCreated,
  checkoutReset,
} = checkoutSlice.actions

export default checkoutSlice.reducer

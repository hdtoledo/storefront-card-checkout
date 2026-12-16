import type { ZodType } from 'zod'
import { env } from '../env'
import { withTimeout } from './http'
import {
  apiErrorBodySchema,
  productsSchema,
  quoteSchema,
  transactionViewSchema,
  type Product,
  type Quote,
  type TransactionView,
} from './schemas'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly fieldErrors?: Record<string, string[]>

  constructor(status: number, code: string, fieldErrors?: Record<string, string[]>) {
    super(code)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fieldErrors = fieldErrors
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST'
  body?: unknown
  headers?: Record<string, string>
  signal?: AbortSignal
}

/**
 * Cliente HTTP único: valida con Zod cada respuesta (un payload inválido es un error, no datos),
 * normaliza los errores de la API y propaga la cancelación sin convertirla en error de red.
 */
export async function request<T>(
  path: string,
  schema: ZodType<T>,
  { method = 'GET', body, headers, signal }: RequestOptions = {},
): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${env.apiUrl}${path}`, {
      method,
      headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: withTimeout(signal),
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new ApiError(0, 'NETWORK_ERROR')
  }

  const payload: unknown = await response.json().catch(() => null)

  if (!response.ok) {
    const parsed = apiErrorBodySchema.safeParse(payload)
    throw parsed.success
      ? new ApiError(response.status, parsed.data.code, parsed.data.fieldErrors)
      : new ApiError(response.status, 'UNKNOWN_ERROR')
  }

  const parsed = schema.safeParse(payload)
  if (!parsed.success) throw new ApiError(502, 'INVALID_RESPONSE')
  return parsed.data
}

export interface CheckoutPayload {
  productId: string
  quantity: number
  customer: { fullName: string; email: string; phone: string }
  delivery: { address: string; city: string; region: string; phone: string }
}

export const api = {
  listProducts: (signal?: AbortSignal): Promise<Product[]> =>
    request('/products', productsSchema, { signal }),

  getQuote: (productId: string, quantity: number, signal?: AbortSignal): Promise<Quote> =>
    request(`/quotes?productId=${encodeURIComponent(productId)}&quantity=${quantity}`, quoteSchema, {
      signal,
    }),

  createTransaction: (
    payload: CheckoutPayload,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<TransactionView> =>
    request('/transactions', transactionViewSchema, {
      method: 'POST',
      body: payload,
      headers: { 'Idempotency-Key': idempotencyKey },
      signal,
    }),

  payTransaction: (
    transactionId: string,
    cardToken: string,
    installments: number,
    signal?: AbortSignal,
  ): Promise<TransactionView> =>
    request(`/transactions/${encodeURIComponent(transactionId)}/payment`, transactionViewSchema, {
      method: 'POST',
      body: { cardToken, installments },
      signal,
    }),

  getTransaction: (transactionId: string, signal?: AbortSignal): Promise<TransactionView> =>
    request(`/transactions/${encodeURIComponent(transactionId)}`, transactionViewSchema, { signal }),
}

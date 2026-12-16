import { z } from 'zod'

/** Solo rutas propias (/products/x.svg): una URL externa permitiría rastreo o contenido mixto. */
const localImage = z.string().regex(/^\/products\/[\w.-]+$/)

export const productSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  priceCents: z.number().int(),
  stock: z.number().int(),
  imageUrl: localImage,
})
export const productsSchema = z.array(productSchema)
export type Product = z.infer<typeof productSchema>

export const amountsSchema = z.object({
  productAmountCents: z.number().int(),
  baseFeeCents: z.number().int(),
  deliveryFeeCents: z.number().int(),
  totalCents: z.number().int(),
})

export const quoteSchema = z.object({
  product: z.object({
    id: z.string(),
    name: z.string(),
    imageUrl: localImage,
    priceCents: z.number().int(),
    stock: z.number().int(),
  }),
  quantity: z.number().int(),
  amounts: amountsSchema,
})
export type Quote = z.infer<typeof quoteSchema>

export const transactionStatusSchema = z.enum(['PENDING', 'APPROVED', 'DECLINED', 'ERROR'])
export type TransactionStatus = z.infer<typeof transactionStatusSchema>

export const transactionViewSchema = z.object({
  id: z.string(),
  reference: z.string(),
  status: transactionStatusSchema,
  statusMessage: z.string().nullable(),
  quantity: z.number().int(),
  amounts: z.object({
    productCents: z.number().int(),
    baseFeeCents: z.number().int(),
    deliveryFeeCents: z.number().int(),
    totalCents: z.number().int(),
  }),
  product: z.object({ id: z.string(), name: z.string(), imageUrl: localImage }),
  customer: z.object({ fullName: z.string(), email: z.string() }),
  delivery: z.object({
    id: z.string(),
    status: z.enum(['AWAITING_PAYMENT', 'READY_TO_SHIP', 'CANCELLED']),
    address: z.string(),
    city: z.string(),
    region: z.string(),
  }),
  createdAt: z.string(),
})
export type TransactionView = z.infer<typeof transactionViewSchema>

/** Cuerpo de error estándar de la API. */
export const apiErrorBodySchema = z.object({
  code: z.string(),
  statusCode: z.number().optional(),
  fieldErrors: z.record(z.string(), z.array(z.string())).optional(),
})

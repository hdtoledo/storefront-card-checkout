import { z } from 'zod';
import { MAX_QUANTITY } from '../domain/money';

const phone = z.string().trim().regex(/^\+?[0-9]{7,15}$/, 'Teléfono inválido');
const text = (min: number, max: number) => z.string().trim().min(min).max(max);

export const idempotencyKeySchema = z.uuid();

export const createTransactionSchema = z.strictObject({
  productId: z.uuid(),
  quantity: z.number().int().min(1).max(MAX_QUANTITY),
  customer: z.strictObject({
    fullName: text(3, 120),
    email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
    phone,
  }),
  delivery: z.strictObject({
    address: text(5, 200),
    city: text(2, 80),
    region: text(2, 80),
    phone,
  }),
});

export const payTransactionSchema = z.strictObject({
  // Token generado por el navegador con la llave pública: nunca llega el número de tarjeta.
  cardToken: z.string().regex(/^tok_[A-Za-z0-9_]{4,120}$/, 'Token de tarjeta inválido'),
  installments: z.number().int().min(1).max(36).default(1),
});

export type CreateTransactionDto = z.infer<typeof createTransactionSchema>;
export type PayTransactionDto = z.infer<typeof payTransactionSchema>;

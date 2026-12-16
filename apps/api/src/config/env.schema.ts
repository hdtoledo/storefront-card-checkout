import { z } from 'zod';

const csv = z
  .string()
  .min(1)
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  )
  .pipe(z.array(z.url()).min(1));

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  CORS_ORIGIN: csv,
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),

  DATABASE_URL: z.string().min(1),

  PAYMENT_API_URL: z.url(),
  PAYMENT_PUBLIC_KEY: z.string().min(1),
  PAYMENT_PRIVATE_KEY: z.string().min(1),
  PAYMENT_EVENTS_SECRET: z.string().min(1),
  PAYMENT_INTEGRITY_SECRET: z.string().min(1),

  BASE_FEE_COP: z.coerce.number().int().min(0),
  DELIVERY_FEE_COP: z.coerce.number().int().min(0),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Valida el entorno al arrancar. Lanza un error con los nombres de las
 * variables inválidas, nunca con sus valores (pueden ser secretos).
 */
export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    const invalid = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))];
    throw new Error(`Configuración de entorno inválida. Revisa: ${invalid.join(', ')}`);
  }
  return result.data;
}

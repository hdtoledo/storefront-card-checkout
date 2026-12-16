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
  .pipe(z.array(z.url()).min(1))
  // Normaliza a origin: "http://localhost:5173/" -> "http://localhost:5173" (CORS compara exacto).
  .transform((urls) => urls.map((url) => new URL(url).origin));

const baseSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  CORS_ORIGIN: csv,
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),

  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'debe ser una URL de PostgreSQL'),

  PAYMENT_API_URL: z.url(),
  PAYMENT_PUBLIC_KEY: z.string().min(1),
  PAYMENT_PRIVATE_KEY: z.string().min(1),
  PAYMENT_EVENTS_SECRET: z.string().min(1),
  PAYMENT_INTEGRITY_SECRET: z.string().min(1),

  BASE_FEE_COP: z.coerce.number().int().min(0),
  DELIVERY_FEE_COP: z.coerce.number().int().min(0),
});

/** En producción todo el tráfico saliente y los orígenes permitidos van por HTTPS. */
export const envSchema = baseSchema.superRefine((env, ctx) => {
  if (env.NODE_ENV !== 'production') return;
  if (!env.PAYMENT_API_URL.startsWith('https://')) {
    ctx.addIssue({ code: 'custom', path: ['PAYMENT_API_URL'], message: 'debe usar https' });
  }
  if (env.CORS_ORIGIN.some((origin) => !origin.startsWith('https://'))) {
    ctx.addIssue({ code: 'custom', path: ['CORS_ORIGIN'], message: 'debe usar https' });
  }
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

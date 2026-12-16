import type { Env } from '../config/env.schema';
import type { CheckoutConfig } from './application/checkout.config';
import type { GatewayConfig } from './infrastructure/http-payment.gateway';

const CENTS_PER_PESO = 100;

export function buildCheckoutConfig(env: Pick<Env, 'BASE_FEE_COP' | 'DELIVERY_FEE_COP'>): CheckoutConfig {
  return {
    baseFeeCents: env.BASE_FEE_COP * CENTS_PER_PESO,
    deliveryFeeCents: env.DELIVERY_FEE_COP * CENTS_PER_PESO,
    pollAttempts: 8,
    pollIntervalMs: 1500,
  };
}

export function buildGatewayConfig(
  env: Pick<Env, 'PAYMENT_API_URL' | 'PAYMENT_PUBLIC_KEY' | 'PAYMENT_PRIVATE_KEY' | 'PAYMENT_INTEGRITY_SECRET'>,
): GatewayConfig {
  return {
    apiUrl: env.PAYMENT_API_URL.replace(/\/+$/, ''),
    publicKey: env.PAYMENT_PUBLIC_KEY,
    privateKey: env.PAYMENT_PRIVATE_KEY,
    integritySecret: env.PAYMENT_INTEGRITY_SECRET,
    timeoutMs: 10_000,
  };
}

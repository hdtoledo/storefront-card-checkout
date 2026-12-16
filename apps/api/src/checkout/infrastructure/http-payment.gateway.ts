import { createHash } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { z } from 'zod';
import { err, ok, type Result } from '../../shared/result';
import type {
  ChargeRequest,
  GatewayCharge,
  GatewayError,
  PaymentGateway,
} from '../application/ports/payment-gateway.port';

export interface GatewayConfig {
  readonly apiUrl: string;
  readonly publicKey: string;
  readonly privateKey: string;
  readonly integritySecret: string;
  readonly timeoutMs: number;
}

const chargeData = z.object({
  id: z.string().min(1),
  status: z.enum(['PENDING', 'APPROVED', 'DECLINED', 'VOIDED', 'ERROR']),
  status_message: z.string().nullish(),
});

const chargeSchema = z.object({ data: chargeData });
const listSchema = z.object({ data: z.array(chargeData) });

const merchantSchema = z.object({
  data: z.object({
    presigned_acceptance: z.object({ acceptance_token: z.string().min(1) }),
    presigned_personal_data_auth: z.object({ acceptance_token: z.string().min(1) }),
  }),
});

const CURRENCY = 'COP';

/**
 * Adaptador HTTP de la pasarela (sandbox). El cobro usa un token de tarjeta generado por el
 * navegador con la llave pública: el backend nunca recibe ni guarda el número ni el CVC.
 * Los errores se reducen a UNAVAILABLE/REJECTED; ni cuerpos ni llaves se registran.
 */
export class HttpPaymentGateway implements PaymentGateway {
  private readonly logger = new Logger(HttpPaymentGateway.name);

  constructor(private readonly config: GatewayConfig) {}

  async charge(request: ChargeRequest): Promise<Result<GatewayCharge, GatewayError>> {
    // Los tokens de aceptación son de un solo uso: se piden frescos en cada cobro.
    const merchant = await this.send('GET', '/merchants/info', {
      'x-merchant-public-key': this.config.publicKey,
    });
    if (!merchant.ok) return merchant;
    const parsedMerchant = merchantSchema.safeParse(merchant.value);
    if (!parsedMerchant.success) return this.unavailable('merchants/info con forma inesperada');

    const { presigned_acceptance, presigned_personal_data_auth } = parsedMerchant.data.data;
    const response = await this.send(
      'POST',
      '/transactions',
      { Authorization: `Bearer ${this.config.privateKey}` },
      {
        acceptance_token: presigned_acceptance.acceptance_token,
        accept_personal_auth: presigned_personal_data_auth.acceptance_token,
        amount_in_cents: request.amountInCents,
        currency: CURRENCY,
        customer_email: request.customerEmail,
        reference: request.reference,
        signature: this.sign(request.reference, request.amountInCents),
        payment_method: { type: 'CARD', token: request.cardToken, installments: request.installments },
      },
    );
    return response.ok ? this.parseCharge(response.value) : response;
  }

  async getCharge(gatewayTransactionId: string): Promise<Result<GatewayCharge, GatewayError>> {
    const response = await this.send(
      'GET',
      `/transactions/${encodeURIComponent(gatewayTransactionId)}`,
      { Authorization: `Bearer ${this.config.privateKey}` },
    );
    return response.ok ? this.parseCharge(response.value) : response;
  }

  async findByReference(reference: string): Promise<Result<GatewayCharge | null, GatewayError>> {
    const response = await this.send(
      'GET',
      `/transactions?reference=${encodeURIComponent(reference)}`,
      { Authorization: `Bearer ${this.config.privateKey}` },
    );
    if (!response.ok) return response;
    const parsed = listSchema.safeParse(response.value);
    if (!parsed.success) return this.unavailable('búsqueda por referencia con forma inesperada');
    const [first] = parsed.data.data;
    return ok(
      first
        ? {
            gatewayTransactionId: first.id,
            status: first.status,
            statusMessage: first.status_message ?? null,
          }
        : null,
    );
  }

  /** SHA-256(referencia + monto + moneda + secreto de integridad), calculado solo en el servidor. */
  private sign(reference: string, amountInCents: number): string {
    return createHash('sha256')
      .update(`${reference}${amountInCents}${CURRENCY}${this.config.integritySecret}`)
      .digest('hex');
  }

  private parseCharge(payload: unknown): Result<GatewayCharge, GatewayError> {
    const parsed = chargeSchema.safeParse(payload);
    if (!parsed.success) return this.unavailable('transacción con forma inesperada');
    const { id, status, status_message } = parsed.data.data;
    return ok({ gatewayTransactionId: id, status, statusMessage: status_message ?? null });
  }

  private async send(
    method: 'GET' | 'POST',
    path: string,
    headers: Record<string, string>,
    body?: unknown,
  ): Promise<Result<unknown, GatewayError>> {
    try {
      const response = await fetch(`${this.config.apiUrl}${path}`, {
        method,
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
      if (response.ok) return ok(await response.json());
      // 4xx de validación: datos de entrada rechazados. Cualquier otro estado es incierto.
      if (response.status === 422 || response.status === 400) {
        this.logger.warn(`${method} ${path} -> ${response.status}`);
        return err({ kind: 'REJECTED' });
      }
      return this.unavailable(`${method} ${path} -> ${response.status}`);
    } catch {
      return this.unavailable(`${method} ${path} sin respuesta`);
    }
  }

  private unavailable(reason: string): Result<never, GatewayError> {
    this.logger.error(`Pasarela no disponible: ${reason}`);
    return err({ kind: 'UNAVAILABLE' });
  }
}

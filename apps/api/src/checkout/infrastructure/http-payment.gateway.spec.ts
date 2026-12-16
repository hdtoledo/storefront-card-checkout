import { createHash } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { HttpPaymentGateway, type GatewayConfig } from './http-payment.gateway';
import type { ChargeRequest } from '../application/ports/payment-gateway.port';

const config: GatewayConfig = {
  apiUrl: 'https://api.example.com/v1',
  publicKey: 'pub_test_fake',
  privateKey: 'prv_test_fake_secret',
  integritySecret: 'integ_test_fake',
  timeoutMs: 5000,
};

const request: ChargeRequest = {
  reference: 'ORD-123',
  amountInCents: 1_800_000,
  customerEmail: 'ana@example.com',
  cardToken: 'tok_stagtest_abc123',
  installments: 3,
};

const merchantBody = {
  data: {
    presigned_acceptance: { acceptance_token: 'a' },
    presigned_personal_data_auth: { acceptance_token: 'b' },
  },
};

const jsonResponse = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('HttpPaymentGateway', () => {
  const gateway = new HttpPaymentGateway(config);
  let fetchSpy: jest.SpiedFunction<typeof fetch>;
  let errorSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    fetchSpy = jest.spyOn(globalThis, 'fetch');
    errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  const loggedText = (): string =>
    JSON.stringify([...errorSpy.mock.calls, ...warnSpy.mock.calls]);

  const expectNoSecretsLogged = (): void => {
    expect(loggedText()).not.toContain(config.privateKey);
    expect(loggedText()).not.toContain(request.cardToken);
  };

  describe('charge', () => {
    it('obtiene tokens de aceptación y crea la transacción firmada', async () => {
      fetchSpy
        .mockResolvedValueOnce(jsonResponse(200, merchantBody))
        .mockResolvedValueOnce(
          jsonResponse(201, { data: { id: 'g-1', status: 'PENDING', status_message: null } }),
        );

      const result = await gateway.charge(request);

      expect(result).toEqual({
        ok: true,
        value: { gatewayTransactionId: 'g-1', status: 'PENDING', statusMessage: null },
      });

      const [merchantUrl, merchantInit] = fetchSpy.mock.calls[0] ?? [];
      expect(merchantUrl).toBe(`${config.apiUrl}/merchants/info`);
      expect(merchantInit?.method).toBe('GET');
      expect(merchantInit?.headers).toMatchObject({ 'x-merchant-public-key': config.publicKey });
      expect(merchantInit?.signal).toBeInstanceOf(AbortSignal);

      const [chargeUrl, chargeInit] = fetchSpy.mock.calls[1] ?? [];
      expect(chargeUrl).toBe(`${config.apiUrl}/transactions`);
      expect(chargeInit?.method).toBe('POST');
      expect(chargeInit?.headers).toMatchObject({ Authorization: `Bearer ${config.privateKey}` });
      expect(chargeInit?.signal).toBeInstanceOf(AbortSignal);

      const signature = createHash('sha256')
        .update(`${request.reference}${request.amountInCents}COP${config.integritySecret}`)
        .digest('hex');
      expect(JSON.parse(String(chargeInit?.body))).toEqual({
        acceptance_token: 'a',
        accept_personal_auth: 'b',
        amount_in_cents: request.amountInCents,
        currency: 'COP',
        customer_email: request.customerEmail,
        reference: request.reference,
        signature,
        payment_method: { type: 'CARD', token: request.cardToken, installments: 3 },
      });
      expectNoSecretsLogged();
    });

    it('conserva status_message cuando viene informado', async () => {
      fetchSpy
        .mockResolvedValueOnce(jsonResponse(200, merchantBody))
        .mockResolvedValueOnce(
          jsonResponse(201, { data: { id: 'g-2', status: 'DECLINED', status_message: 'Fondos' } }),
        );

      await expect(gateway.charge(request)).resolves.toEqual({
        ok: true,
        value: { gatewayTransactionId: 'g-2', status: 'DECLINED', statusMessage: 'Fondos' },
      });
    });

    it('merchants/info con 500 -> UNAVAILABLE y no intenta cobrar', async () => {
      fetchSpy.mockResolvedValueOnce(jsonResponse(500, {}));

      await expect(gateway.charge(request)).resolves.toEqual({ ok: false, error: { kind: 'UNAVAILABLE' } });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy).toHaveBeenCalled();
    });

    it('merchants/info con forma inválida -> UNAVAILABLE', async () => {
      fetchSpy.mockResolvedValueOnce(jsonResponse(200, { data: {} }));

      await expect(gateway.charge(request)).resolves.toEqual({ ok: false, error: { kind: 'UNAVAILABLE' } });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it.each([422, 400])('POST /transactions con %d -> REJECTED', async (status) => {
      fetchSpy
        .mockResolvedValueOnce(jsonResponse(200, merchantBody))
        .mockResolvedValueOnce(jsonResponse(status, { error: { messages: { token: ['malo'] } } }));

      await expect(gateway.charge(request)).resolves.toEqual({ ok: false, error: { kind: 'REJECTED' } });
      expect(warnSpy).toHaveBeenCalled();
      expectNoSecretsLogged();
    });

    it.each([500, 401])('POST /transactions con %d -> UNAVAILABLE', async (status) => {
      fetchSpy
        .mockResolvedValueOnce(jsonResponse(200, merchantBody))
        .mockResolvedValueOnce(jsonResponse(status, {}));

      await expect(gateway.charge(request)).resolves.toEqual({ ok: false, error: { kind: 'UNAVAILABLE' } });
      expectNoSecretsLogged();
    });

    it('un fetch que lanza (timeout/red) -> UNAVAILABLE', async () => {
      fetchSpy.mockRejectedValue(new Error(`fallo de red con ${config.privateKey}`));

      await expect(gateway.charge(request)).resolves.toEqual({ ok: false, error: { kind: 'UNAVAILABLE' } });
      expectNoSecretsLogged();
    });

    it('respuesta 201 con forma inválida -> UNAVAILABLE', async () => {
      fetchSpy
        .mockResolvedValueOnce(jsonResponse(200, merchantBody))
        .mockResolvedValueOnce(jsonResponse(201, { data: { id: '', status: 'RARO' } }));

      await expect(gateway.charge(request)).resolves.toEqual({ ok: false, error: { kind: 'UNAVAILABLE' } });
    });
  });

  describe('findByReference', () => {
    it('devuelve el primer elemento y codifica la referencia en la URL', async () => {
      fetchSpy.mockResolvedValueOnce(
        jsonResponse(200, {
          data: [
            { id: 'g-9', status: 'APPROVED', status_message: 'ok' },
            { id: 'g-10', status: 'PENDING' },
          ],
        }),
      );

      const result = await gateway.findByReference('ORD 1&x=y');

      expect(result).toEqual({
        ok: true,
        value: { gatewayTransactionId: 'g-9', status: 'APPROVED', statusMessage: 'ok' },
      });
      const [url, init] = fetchSpy.mock.calls[0] ?? [];
      expect(url).toBe(`${config.apiUrl}/transactions?reference=ORD%201%26x%3Dy`);
      expect(init?.method).toBe('GET');
      expect(init?.headers).toMatchObject({ Authorization: `Bearer ${config.privateKey}` });
    });

    it('statusMessage ausente -> null', async () => {
      fetchSpy.mockResolvedValueOnce(jsonResponse(200, { data: [{ id: 'g-9', status: 'PENDING' }] }));

      await expect(gateway.findByReference('ORD-1')).resolves.toEqual({
        ok: true,
        value: { gatewayTransactionId: 'g-9', status: 'PENDING', statusMessage: null },
      });
    });

    it('lista vacía -> ok(null)', async () => {
      fetchSpy.mockResolvedValueOnce(jsonResponse(200, { data: [] }));

      await expect(gateway.findByReference('ORD-1')).resolves.toEqual({ ok: true, value: null });
    });

    it.each([404, 500, 401])('estado %d -> UNAVAILABLE', async (status) => {
      fetchSpy.mockResolvedValueOnce(jsonResponse(status, {}));

      await expect(gateway.findByReference('ORD-1')).resolves.toEqual({
        ok: false,
        error: { kind: 'UNAVAILABLE' },
      });
      expectNoSecretsLogged();
    });

    it.each([400, 422])('estado %d -> REJECTED', async (status) => {
      fetchSpy.mockResolvedValueOnce(jsonResponse(status, {}));

      await expect(gateway.findByReference('ORD-1')).resolves.toEqual({
        ok: false,
        error: { kind: 'REJECTED' },
      });
    });

    it('fetch que lanza -> UNAVAILABLE', async () => {
      fetchSpy.mockRejectedValue(new Error('red'));

      await expect(gateway.findByReference('ORD-1')).resolves.toEqual({
        ok: false,
        error: { kind: 'UNAVAILABLE' },
      });
    });

    it('data que no es arreglo -> UNAVAILABLE', async () => {
      fetchSpy.mockResolvedValueOnce(jsonResponse(200, { data: { id: 'g-1' } }));

      await expect(gateway.findByReference('ORD-1')).resolves.toEqual({
        ok: false,
        error: { kind: 'UNAVAILABLE' },
      });
    });
  });

  describe('getCharge', () => {
    it('consulta la transacción con la llave privada y el id codificado', async () => {
      fetchSpy.mockResolvedValueOnce(
        jsonResponse(200, { data: { id: 'g 1', status: 'APPROVED', status_message: 'ok' } }),
      );

      const result = await gateway.getCharge('g 1');

      expect(result).toEqual({
        ok: true,
        value: { gatewayTransactionId: 'g 1', status: 'APPROVED', statusMessage: 'ok' },
      });
      const [url, init] = fetchSpy.mock.calls[0] ?? [];
      expect(url).toBe(`${config.apiUrl}/transactions/g%201`);
      expect(init?.method).toBe('GET');
      expect(init?.body).toBeUndefined();
      expect(init?.headers).toMatchObject({ Authorization: `Bearer ${config.privateKey}` });
    });

    it('404 -> UNAVAILABLE', async () => {
      fetchSpy.mockResolvedValueOnce(jsonResponse(404, {}));

      await expect(gateway.getCharge('g-1')).resolves.toEqual({ ok: false, error: { kind: 'UNAVAILABLE' } });
      expectNoSecretsLogged();
    });
  });
});

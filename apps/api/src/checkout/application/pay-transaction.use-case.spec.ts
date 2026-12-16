import { err, ok } from '../../shared/result';
import {
  checkoutConfig,
  makeDetails,
  makeGateway,
  makeSleeper,
  makeTransactionRepo,
} from '../../testing/checkout.fixtures';
import type { CheckoutConfig } from './checkout.config';
import type { GatewayCharge } from './ports/payment-gateway.port';
import { PayTransactionUseCase } from './pay-transaction.use-case';
import { TransactionReconciler } from './transaction-reconciler.service';
import { TransactionSettler } from './transaction-settler.service';

const command = { transactionId: 'tx-1', cardToken: 'tok_stagtest_abc123', installments: 1 };

const charge = (status: GatewayCharge['status'], statusMessage: string | null = null): GatewayCharge => ({
  gatewayTransactionId: 'g-1',
  status,
  statusMessage,
});

describe('PayTransactionUseCase', () => {
  const setup = (config: CheckoutConfig = checkoutConfig) => {
    const transactions = makeTransactionRepo();
    const gateway = makeGateway();
    const sleeper = makeSleeper();
    transactions.findById.mockResolvedValue(makeDetails());
    transactions.reserveStock.mockResolvedValue(true);
    transactions.claimCharge.mockResolvedValue(true);
    transactions.finalize.mockImplementation(async (cmd) =>
      makeDetails({ transaction: { status: cmd.status, statusMessage: cmd.statusMessage } }),
    );
    gateway.findByReference.mockResolvedValue(ok(null));
    const settler = new TransactionSettler(transactions);
    const reconciler = new TransactionReconciler(transactions, gateway, config, settler);
    const useCase = new PayTransactionUseCase(transactions, gateway, sleeper, config, settler, reconciler);
    return { transactions, gateway, sleeper, useCase };
  };

  it('transacción inexistente: TRANSACTION_NOT_FOUND', async () => {
    const { transactions, useCase } = setup();
    transactions.findById.mockResolvedValue(null);
    expect(await useCase.execute(command)).toEqual({
      ok: false,
      error: { code: 'TRANSACTION_NOT_FOUND' },
    });
  });

  it.each(['APPROVED', 'DECLINED', 'ERROR'] as const)(
    'ya cerrada como %s: la devuelve sin reservar ni cobrar (idempotente)',
    async (status) => {
      const { transactions, gateway, useCase } = setup();
      transactions.findById.mockResolvedValue(makeDetails({ transaction: { status } }));
      const result = await useCase.execute(command);
      expect(result).toMatchObject({ ok: true, value: { transaction: { status } } });
      expect(transactions.reserveStock).not.toHaveBeenCalled();
      expect(gateway.charge).not.toHaveBeenCalled();
    },
  );

  it('flujo aprobado: reserva, reclama el cobro, cobra con el monto del servidor, registra y cierra', async () => {
    const { transactions, gateway, sleeper, useCase } = setup();
    gateway.charge.mockResolvedValue(ok(charge('APPROVED')));

    const result = await useCase.execute(command);

    expect(transactions.reserveStock).toHaveBeenCalledWith('tx-1');
    expect(transactions.claimCharge).toHaveBeenCalledWith('tx-1', expect.any(Date));
    expect(gateway.charge).toHaveBeenCalledWith({
      reference: 'ORD-abc',
      amountInCents: 3_100_000,
      customerEmail: 'ana@example.com',
      cardToken: 'tok_stagtest_abc123',
      installments: 1,
    });
    expect(transactions.attachGatewayTransaction).toHaveBeenCalledWith('tx-1', 'g-1');
    expect(transactions.finalize).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'APPROVED', deliveryStatus: 'READY_TO_SHIP', releaseStock: false }),
    );
    expect(sleeper.sleep).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ok: true, value: { transaction: { status: 'APPROVED' } } });
  });

  it('el reclamo caduca según claimStaleMs', async () => {
    const { transactions, gateway, useCase } = setup();
    gateway.charge.mockResolvedValue(ok(charge('APPROVED')));
    const before = Date.now();

    await useCase.execute(command);

    const staleBefore = transactions.claimCharge.mock.calls[0]![1];
    expect(before - staleBefore.getTime()).toBeGreaterThanOrEqual(checkoutConfig.claimStaleMs - 50);
  });

  describe('concurrencia: nunca cobra dos veces', () => {
    it('dos pagos simultáneos: solo el que gana el reclamo llama a la pasarela', async () => {
      const { transactions, gateway, useCase } = setup();
      transactions.claimCharge.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      gateway.charge.mockResolvedValue(ok(charge('APPROVED')));

      const [first, second] = await Promise.all([useCase.execute(command), useCase.execute(command)]);

      expect(gateway.charge).toHaveBeenCalledTimes(1);
      expect(first.ok && second.ok).toBe(true);
    });

    it('quien pierde el reclamo no cobra, no cierra y devuelve el estado actual (PENDING)', async () => {
      const { transactions, gateway, useCase } = setup();
      transactions.claimCharge.mockResolvedValue(false);

      const result = await useCase.execute(command);

      expect(gateway.charge).not.toHaveBeenCalled();
      expect(transactions.finalize).not.toHaveBeenCalled();
      expect(result).toMatchObject({ ok: true, value: { transaction: { status: 'PENDING' } } });
    });

    it('si la transacción desaparece mientras otra solicitud cobraba: TRANSACTION_NOT_FOUND', async () => {
      const { transactions, useCase } = setup();
      transactions.claimCharge.mockResolvedValue(false);
      transactions.findById.mockResolvedValueOnce(makeDetails()).mockResolvedValueOnce(null);

      expect(await useCase.execute(command)).toEqual({
        ok: false,
        error: { code: 'TRANSACTION_NOT_FOUND' },
      });
    });
  });

  describe('reintentos tras un intento previo', () => {
    it('cobro ya registrado en la pasarela: solo consulta, sin reclamar ni cobrar', async () => {
      const { transactions, gateway, useCase } = setup();
      transactions.findById.mockResolvedValue(
        makeDetails({ transaction: { gatewayTransactionId: 'g-1', stockReserved: true } }),
      );
      gateway.getCharge.mockResolvedValue(ok(charge('APPROVED')));

      const result = await useCase.execute(command);

      expect(gateway.charge).not.toHaveBeenCalled();
      expect(transactions.claimCharge).not.toHaveBeenCalled();
      expect(gateway.getCharge).toHaveBeenCalledWith('g-1');
      expect(result).toMatchObject({ ok: true, value: { transaction: { status: 'APPROVED' } } });
    });

    it('si la consulta del cobro registrado falla: PAYMENT_PROVIDER_UNAVAILABLE', async () => {
      const { transactions, gateway, useCase } = setup();
      transactions.findById.mockResolvedValue(
        makeDetails({ transaction: { gatewayTransactionId: 'g-1' } }),
      );
      gateway.getCharge.mockResolvedValue(err({ kind: 'UNAVAILABLE' }));

      expect(await useCase.execute(command)).toEqual({
        ok: false,
        error: { code: 'PAYMENT_PROVIDER_UNAVAILABLE' },
      });
      expect(gateway.charge).not.toHaveBeenCalled();
    });

    const attempted = () =>
      makeDetails({
        transaction: { chargeAttemptedAt: new Date('2026-12-16T10:00:30.000Z'), stockReserved: true },
      });

    it('intento incierto previo y la pasarela SÍ tiene el cobro: lo adopta por referencia sin cobrar', async () => {
      const { transactions, gateway, useCase } = setup();
      transactions.findById.mockResolvedValue(attempted());
      gateway.findByReference.mockResolvedValue(ok(charge('APPROVED')));

      const result = await useCase.execute(command);

      expect(gateway.findByReference).toHaveBeenCalledWith('ORD-abc');
      expect(transactions.attachGatewayTransaction).toHaveBeenCalledWith('tx-1', 'g-1');
      expect(gateway.charge).not.toHaveBeenCalled();
      expect(transactions.claimCharge).not.toHaveBeenCalled();
      expect(result).toMatchObject({ ok: true, value: { transaction: { status: 'APPROVED' } } });
    });

    it('intento incierto previo y la pasarela NO tiene el cobro: reclama y cobra', async () => {
      const { transactions, gateway, useCase } = setup();
      transactions.findById.mockResolvedValue(attempted());
      gateway.charge.mockResolvedValue(ok(charge('APPROVED')));

      await useCase.execute(command);

      expect(transactions.claimCharge).toHaveBeenCalled();
      expect(gateway.charge).toHaveBeenCalledTimes(1);
    });

    it('intento incierto previo y no se puede verificar en la pasarela: no cobra', async () => {
      const { transactions, gateway, useCase } = setup();
      transactions.findById.mockResolvedValue(attempted());
      gateway.findByReference.mockResolvedValue(err({ kind: 'UNAVAILABLE' }));

      expect(await useCase.execute(command)).toEqual({
        ok: false,
        error: { code: 'PAYMENT_PROVIDER_UNAVAILABLE' },
      });
      expect(gateway.charge).not.toHaveBeenCalled();
      expect(transactions.claimCharge).not.toHaveBeenCalled();
    });
  });

  describe('sondeo del resultado', () => {
    it('sondea mientras la pasarela está PENDING hasta obtener el resultado', async () => {
      const { gateway, sleeper, transactions, useCase } = setup();
      gateway.charge.mockResolvedValue(ok(charge('PENDING')));
      gateway.getCharge
        .mockResolvedValueOnce(ok(charge('PENDING')))
        .mockResolvedValueOnce(ok(charge('APPROVED')));

      const result = await useCase.execute(command);

      expect(sleeper.sleep).toHaveBeenCalledTimes(2);
      expect(sleeper.sleep).toHaveBeenCalledWith(checkoutConfig.pollIntervalMs);
      expect(gateway.getCharge).toHaveBeenCalledTimes(2);
      expect(transactions.finalize).toHaveBeenCalledTimes(1);
      expect(result).toMatchObject({ ok: true, value: { transaction: { status: 'APPROVED' } } });
    });

    it('rechazada: cierra como DECLINED, cancela la entrega y repone el stock', async () => {
      const { gateway, transactions, useCase } = setup();
      gateway.charge.mockResolvedValue(ok(charge('DECLINED', 'Fondos insuficientes')));

      const result = await useCase.execute(command);

      expect(transactions.finalize).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'DECLINED',
          statusMessage: 'Fondos insuficientes',
          deliveryStatus: 'CANCELLED',
          releaseStock: true,
        }),
      );
      expect(result).toMatchObject({ ok: true, value: { transaction: { status: 'DECLINED' } } });
    });

    it('agota los sondeos: devuelve PENDING sin cerrar (la consulta posterior reconcilia)', async () => {
      const { gateway, transactions, sleeper, useCase } = setup();
      gateway.charge.mockResolvedValue(ok(charge('PENDING')));
      gateway.getCharge.mockResolvedValue(ok(charge('PENDING')));

      const result = await useCase.execute(command);

      expect(sleeper.sleep).toHaveBeenCalledTimes(checkoutConfig.pollAttempts);
      expect(transactions.finalize).not.toHaveBeenCalled();
      expect(result).toMatchObject({ ok: true, value: { transaction: { status: 'PENDING' } } });
    });

    it('respeta el plazo máximo: con plazo 0 no sondea y devuelve PENDING', async () => {
      const { gateway, transactions, sleeper, useCase } = setup({ ...checkoutConfig, pollDeadlineMs: 0 });
      gateway.charge.mockResolvedValue(ok(charge('PENDING')));

      const result = await useCase.execute(command);

      expect(sleeper.sleep).not.toHaveBeenCalled();
      expect(transactions.finalize).not.toHaveBeenCalled();
      expect(result).toMatchObject({ ok: true, value: { transaction: { status: 'PENDING' } } });
    });

    it('si la consulta de sondeo falla, deja de sondear y devuelve PENDING', async () => {
      const { gateway, transactions, sleeper, useCase } = setup();
      gateway.charge.mockResolvedValue(ok(charge('PENDING')));
      gateway.getCharge.mockResolvedValue(err({ kind: 'UNAVAILABLE' }));

      const result = await useCase.execute(command);

      expect(sleeper.sleep).toHaveBeenCalledTimes(1);
      expect(transactions.finalize).not.toHaveBeenCalled();
      expect(result).toMatchObject({ ok: true, value: { transaction: { status: 'PENDING' } } });
    });
  });

  describe('errores', () => {
    it('sin stock: OUT_OF_STOCK y no llama a la pasarela ni reclama el cobro', async () => {
      const { transactions, gateway, useCase } = setup();
      transactions.reserveStock.mockResolvedValue(false);

      expect(await useCase.execute(command)).toEqual({ ok: false, error: { code: 'OUT_OF_STOCK' } });
      expect(transactions.claimCharge).not.toHaveBeenCalled();
      expect(gateway.charge).not.toHaveBeenCalled();
    });

    it('la pasarela rechaza los datos: cierra como ERROR (repone stock) y responde PAYMENT_DATA_REJECTED', async () => {
      const { gateway, transactions, useCase } = setup();
      gateway.charge.mockResolvedValue(err({ kind: 'REJECTED' }));

      expect(await useCase.execute(command)).toEqual({
        ok: false,
        error: { code: 'PAYMENT_DATA_REJECTED' },
      });
      expect(transactions.finalize).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'ERROR', deliveryStatus: 'CANCELLED', releaseStock: true }),
      );
    });

    it('pasarela caída (resultado incierto): conserva PENDING y el reclamo, responde 502', async () => {
      const { gateway, transactions, useCase } = setup();
      gateway.charge.mockResolvedValue(err({ kind: 'UNAVAILABLE' }));

      expect(await useCase.execute(command)).toEqual({
        ok: false,
        error: { code: 'PAYMENT_PROVIDER_UNAVAILABLE' },
      });
      expect(transactions.finalize).not.toHaveBeenCalled();
      expect(transactions.attachGatewayTransaction).not.toHaveBeenCalled();
    });
  });
});

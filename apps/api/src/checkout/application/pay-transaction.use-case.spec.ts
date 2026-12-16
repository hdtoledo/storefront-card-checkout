import { err, ok } from '../../shared/result';
import {
  checkoutConfig,
  makeDetails,
  makeGateway,
  makeSleeper,
  makeTransactionRepo,
} from '../../testing/checkout.fixtures';
import type { GatewayCharge } from './ports/payment-gateway.port';
import { PayTransactionUseCase } from './pay-transaction.use-case';
import { TransactionSettler } from './transaction-settler.service';

const command = { transactionId: 'tx-1', cardToken: 'tok_stagtest_abc123', installments: 1 };

const charge = (status: GatewayCharge['status'], statusMessage: string | null = null): GatewayCharge => ({
  gatewayTransactionId: 'g-1',
  status,
  statusMessage,
});

describe('PayTransactionUseCase', () => {
  const setup = () => {
    const transactions = makeTransactionRepo();
    const gateway = makeGateway();
    const sleeper = makeSleeper();
    transactions.findById.mockResolvedValue(makeDetails());
    transactions.reserveStock.mockResolvedValue(true);
    transactions.finalize.mockImplementation(async (cmd) =>
      makeDetails({ transaction: { status: cmd.status, statusMessage: cmd.statusMessage } }),
    );
    const useCase = new PayTransactionUseCase(
      transactions,
      gateway,
      sleeper,
      checkoutConfig,
      new TransactionSettler(transactions),
    );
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

  it('flujo aprobado: reserva, cobra con el monto del servidor, registra la pasarela y cierra', async () => {
    const { transactions, gateway, sleeper, useCase } = setup();
    gateway.charge.mockResolvedValue(ok(charge('APPROVED')));

    const result = await useCase.execute(command);

    expect(transactions.reserveStock).toHaveBeenCalledWith('tx-1');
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

  it('si la consulta de sondeo falla, deja de sondear y devuelve PENDING', async () => {
    const { gateway, transactions, sleeper, useCase } = setup();
    gateway.charge.mockResolvedValue(ok(charge('PENDING')));
    gateway.getCharge.mockResolvedValue(err({ kind: 'UNAVAILABLE' }));

    const result = await useCase.execute(command);

    expect(sleeper.sleep).toHaveBeenCalledTimes(1);
    expect(transactions.finalize).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ok: true, value: { transaction: { status: 'PENDING' } } });
  });

  it('sin stock: OUT_OF_STOCK y no llama a la pasarela', async () => {
    const { transactions, gateway, useCase } = setup();
    transactions.reserveStock.mockResolvedValue(false);

    expect(await useCase.execute(command)).toEqual({ ok: false, error: { code: 'OUT_OF_STOCK' } });
    expect(gateway.charge).not.toHaveBeenCalled();
    expect(transactions.finalize).not.toHaveBeenCalled();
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

  it('pasarela caída (resultado incierto): conserva PENDING y la reserva, responde 502', async () => {
    const { gateway, transactions, useCase } = setup();
    gateway.charge.mockResolvedValue(err({ kind: 'UNAVAILABLE' }));

    expect(await useCase.execute(command)).toEqual({
      ok: false,
      error: { code: 'PAYMENT_PROVIDER_UNAVAILABLE' },
    });
    expect(transactions.finalize).not.toHaveBeenCalled();
    expect(transactions.attachGatewayTransaction).not.toHaveBeenCalled();
  });

  describe('reintento con la transacción ya enviada a la pasarela', () => {
    const sent = () =>
      makeDetails({ transaction: { gatewayTransactionId: 'g-1', stockReserved: true } });

    it('consulta el cobro existente y NUNCA cobra otra vez', async () => {
      const { transactions, gateway, useCase } = setup();
      transactions.findById.mockResolvedValue(sent());
      gateway.getCharge.mockResolvedValue(ok(charge('APPROVED')));

      const result = await useCase.execute(command);

      expect(gateway.charge).not.toHaveBeenCalled();
      expect(gateway.getCharge).toHaveBeenCalledWith('g-1');
      expect(transactions.attachGatewayTransaction).not.toHaveBeenCalled();
      expect(result).toMatchObject({ ok: true, value: { transaction: { status: 'APPROVED' } } });
    });

    it('si la consulta falla responde PAYMENT_PROVIDER_UNAVAILABLE', async () => {
      const { transactions, gateway, useCase } = setup();
      transactions.findById.mockResolvedValue(sent());
      gateway.getCharge.mockResolvedValue(err({ kind: 'UNAVAILABLE' }));

      expect(await useCase.execute(command)).toEqual({
        ok: false,
        error: { code: 'PAYMENT_PROVIDER_UNAVAILABLE' },
      });
      expect(gateway.charge).not.toHaveBeenCalled();
    });
  });
});

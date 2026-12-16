import { err, ok } from '../../shared/result';
import { makeDetails, makeGateway, makeTransactionRepo } from '../../testing/checkout.fixtures';
import { GetTransactionUseCase } from './get-transaction.use-case';
import { TransactionSettler } from './transaction-settler.service';

describe('GetTransactionUseCase', () => {
  const setup = () => {
    const transactions = makeTransactionRepo();
    const gateway = makeGateway();
    transactions.finalize.mockImplementation(async (cmd) =>
      makeDetails({ transaction: { status: cmd.status, gatewayTransactionId: 'g-1' } }),
    );
    const useCase = new GetTransactionUseCase(transactions, gateway, new TransactionSettler(transactions));
    return { transactions, gateway, useCase };
  };

  it('transacción inexistente: TRANSACTION_NOT_FOUND', async () => {
    const { transactions, useCase } = setup();
    transactions.findById.mockResolvedValue(null);
    expect(await useCase.execute('tx-1')).toEqual({
      ok: false,
      error: { code: 'TRANSACTION_NOT_FOUND' },
    });
  });

  it('cerrada: la devuelve tal cual sin consultar la pasarela', async () => {
    const { transactions, gateway, useCase } = setup();
    transactions.findById.mockResolvedValue(makeDetails({ transaction: { status: 'APPROVED' } }));
    const result = await useCase.execute('tx-1');
    expect(result).toMatchObject({ ok: true, value: { transaction: { status: 'APPROVED' } } });
    expect(gateway.getCharge).not.toHaveBeenCalled();
  });

  it('PENDING sin cobro en la pasarela: no hay nada que reconciliar', async () => {
    const { transactions, gateway, useCase } = setup();
    transactions.findById.mockResolvedValue(makeDetails());
    const result = await useCase.execute('tx-1');
    expect(result).toMatchObject({ ok: true, value: { transaction: { status: 'PENDING' } } });
    expect(gateway.getCharge).not.toHaveBeenCalled();
  });

  it('PENDING enviada a la pasarela: reconcilia y cierra con el resultado real', async () => {
    const { transactions, gateway, useCase } = setup();
    transactions.findById.mockResolvedValue(
      makeDetails({ transaction: { gatewayTransactionId: 'g-1', stockReserved: true } }),
    );
    gateway.getCharge.mockResolvedValue(
      ok({ gatewayTransactionId: 'g-1', status: 'DECLINED', statusMessage: 'Rechazada' }),
    );

    const result = await useCase.execute('tx-1');

    expect(gateway.getCharge).toHaveBeenCalledWith('g-1');
    expect(transactions.finalize).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'DECLINED', releaseStock: true }),
    );
    expect(result).toMatchObject({ ok: true, value: { transaction: { status: 'DECLINED' } } });
  });

  it('si la pasarela no responde devuelve el estado actual (PENDING) sin error', async () => {
    const { transactions, gateway, useCase } = setup();
    transactions.findById.mockResolvedValue(makeDetails({ transaction: { gatewayTransactionId: 'g-1' } }));
    gateway.getCharge.mockResolvedValue(err({ kind: 'UNAVAILABLE' }));

    const result = await useCase.execute('tx-1');

    expect(result).toMatchObject({ ok: true, value: { transaction: { status: 'PENDING' } } });
    expect(transactions.finalize).not.toHaveBeenCalled();
  });
});

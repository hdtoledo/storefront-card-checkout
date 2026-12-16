import { ok } from '../../shared/result';
import {
  checkoutConfig,
  makeDetails,
  makeGateway,
  makeTransactionRepo,
} from '../../testing/checkout.fixtures';
import { GetTransactionUseCase } from './get-transaction.use-case';
import { TransactionReconciler } from './transaction-reconciler.service';
import { TransactionSettler } from './transaction-settler.service';

describe('GetTransactionUseCase', () => {
  const setup = () => {
    const transactions = makeTransactionRepo();
    const gateway = makeGateway();
    transactions.finalize.mockImplementation(async (cmd) =>
      makeDetails({ transaction: { status: cmd.status, gatewayTransactionId: 'g-1' } }),
    );
    const reconciler = new TransactionReconciler(
      transactions,
      gateway,
      checkoutConfig,
      new TransactionSettler(transactions),
    );
    return { transactions, gateway, useCase: new GetTransactionUseCase(transactions, reconciler) };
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
    expect(result).toMatchObject({ ok: true, value: { transaction: { status: 'DECLINED' } } });
  });
});

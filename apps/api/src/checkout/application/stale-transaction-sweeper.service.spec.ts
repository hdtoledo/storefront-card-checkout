import { Logger } from '@nestjs/common';
import { checkoutConfig, makeDetails, makeGateway, makeTransactionRepo } from '../../testing/checkout.fixtures';
import { StaleTransactionSweeper } from './stale-transaction-sweeper.service';
import { TransactionReconciler } from './transaction-reconciler.service';
import { TransactionSettler } from './transaction-settler.service';

describe('StaleTransactionSweeper', () => {
  const setup = () => {
    const transactions = makeTransactionRepo();
    const gateway = makeGateway();
    const reconciler = new TransactionReconciler(
      transactions,
      gateway,
      checkoutConfig,
      new TransactionSettler(transactions),
    );
    const reconcile = jest.spyOn(reconciler, 'reconcile').mockImplementation(async (details) => details);
    return { transactions, reconcile, sweeper: new StaleTransactionSweeper(transactions, checkoutConfig, reconciler) };
  };

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('reconcilia cada transacción PENDING antigua y devuelve cuántas procesó', async () => {
    const { transactions, reconcile, sweeper } = setup();
    transactions.findStale.mockResolvedValue([makeDetails(), makeDetails()]);

    expect(await sweeper.sweep()).toBe(2);
    expect(reconcile).toHaveBeenCalledTimes(2);
    const [olderThan, limit] = transactions.findStale.mock.calls[0]!;
    expect(Date.now() - olderThan.getTime()).toBeGreaterThanOrEqual(checkoutConfig.sweepAgeMs - 50);
    expect(limit).toBe(50);
  });

  it('sin transacciones estancadas no hace nada', async () => {
    const { transactions, reconcile, sweeper } = setup();
    transactions.findStale.mockResolvedValue([]);
    expect(await sweeper.sweep()).toBe(0);
    expect(reconcile).not.toHaveBeenCalled();
  });

  it('un fallo no tumba el proceso: se registra y devuelve 0', async () => {
    const { transactions, sweeper } = setup();
    const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    transactions.findStale.mockRejectedValue(new Error('db caída'));

    expect(await sweeper.sweep()).toBe(0);
    expect(logged).toHaveBeenCalled();
  });

  it('un fallo que no es Error también se contiene', async () => {
    const { transactions, sweeper } = setup();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    transactions.findStale.mockRejectedValue('boom');
    expect(await sweeper.sweep()).toBe(0);
  });

  it('un fallo en una fila no aborta el resto del lote', async () => {
    const { transactions, reconcile, sweeper } = setup();
    const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    transactions.findStale.mockResolvedValue([makeDetails(), makeDetails(), makeDetails()]);
    reconcile
      .mockRejectedValueOnce(new Error('falló la primera'))
      .mockRejectedValueOnce('no es un Error')
      .mockImplementationOnce(async (details) => details);

    expect(await sweeper.sweep()).toBe(3);
    expect(reconcile).toHaveBeenCalledTimes(3);
    expect(logged).toHaveBeenCalledTimes(2);
  });

  it('no se solapa: un barrido en curso hace que el siguiente se omita', async () => {
    const { transactions, sweeper } = setup();
    let release: (value: ReturnType<typeof makeDetails>[]) => void = () => undefined;
    transactions.findStale.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));

    const first = sweeper.sweep();
    expect(await sweeper.sweep()).toBe(0); // omitido: el primero sigue en curso
    expect(transactions.findStale).toHaveBeenCalledTimes(1);

    release([]);
    await first;

    transactions.findStale.mockResolvedValueOnce([]);
    await sweeper.sweep(); // al terminar el primero, vuelve a poder ejecutarse
    expect(transactions.findStale).toHaveBeenCalledTimes(2);
  });

  it('programa el barrido periódico al iniciar y lo cancela al destruir', async () => {
    jest.useFakeTimers();
    const { transactions, sweeper } = setup();
    transactions.findStale.mockResolvedValue([]);

    sweeper.onModuleInit();
    await jest.advanceTimersByTimeAsync(checkoutConfig.sweepIntervalMs * 2);
    expect(transactions.findStale).toHaveBeenCalledTimes(2);

    sweeper.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(checkoutConfig.sweepIntervalMs * 2);
    expect(transactions.findStale).toHaveBeenCalledTimes(2);
  });
});

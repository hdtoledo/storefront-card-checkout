import { makeDetails, makeTransactionRepo } from '../../testing/checkout.fixtures';
import { TransactionSettler } from './transaction-settler.service';

describe('TransactionSettler', () => {
  const setup = () => {
    const repo = makeTransactionRepo();
    repo.finalize.mockImplementation(async (command) =>
      makeDetails({ transaction: { status: command.status } }),
    );
    return { repo, settler: new TransactionSettler(repo) };
  };

  it('APPROVED: cierra y deja la entrega lista sin reponer stock', async () => {
    const { repo, settler } = setup();
    const result = await settler.apply('tx-1', {
      gatewayTransactionId: 'g-1',
      status: 'APPROVED',
      statusMessage: null,
    });
    expect(repo.finalize).toHaveBeenCalledWith({
      transactionId: 'tx-1',
      status: 'APPROVED',
      statusMessage: null,
      deliveryStatus: 'READY_TO_SHIP',
      releaseStock: false,
    });
    expect(result.transaction.status).toBe('APPROVED');
  });

  it('DECLINED: cancela la entrega y repone el stock', async () => {
    const { repo, settler } = setup();
    await settler.apply('tx-1', {
      gatewayTransactionId: 'g-1',
      status: 'DECLINED',
      statusMessage: 'Fondos insuficientes',
    });
    expect(repo.finalize).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'DECLINED',
        statusMessage: 'Fondos insuficientes',
        deliveryStatus: 'CANCELLED',
        releaseStock: true,
      }),
    );
  });

  it('VOIDED se trata como ERROR', async () => {
    const { repo, settler } = setup();
    await settler.apply('tx-1', { gatewayTransactionId: 'g-1', status: 'VOIDED', statusMessage: null });
    expect(repo.finalize).toHaveBeenCalledWith(expect.objectContaining({ status: 'ERROR' }));
  });

  it('trunca el mensaje de la pasarela a 200 caracteres', async () => {
    const { repo, settler } = setup();
    await settler.apply('tx-1', {
      gatewayTransactionId: 'g-1',
      status: 'DECLINED',
      statusMessage: 'x'.repeat(500),
    });
    const { statusMessage } = repo.finalize.mock.calls[0]![0];
    expect(statusMessage).toHaveLength(200);
  });

  it('PENDING: no cierra, solo recarga el estado actual', async () => {
    const { repo, settler } = setup();
    repo.findById.mockResolvedValue(makeDetails());
    const result = await settler.apply('tx-1', {
      gatewayTransactionId: 'g-1',
      status: 'PENDING',
      statusMessage: null,
    });
    expect(repo.finalize).not.toHaveBeenCalled();
    expect(result.transaction.status).toBe('PENDING');
  });

  it('PENDING con la transacción inexistente lanza', async () => {
    const { repo, settler } = setup();
    repo.findById.mockResolvedValue(null);
    await expect(
      settler.apply('tx-1', { gatewayTransactionId: 'g-1', status: 'PENDING', statusMessage: null }),
    ).rejects.toThrow();
  });

  it('expire: cierra como ERROR solo si sigue sin cobro (cierre condicional en la base)', async () => {
    const { repo, settler } = setup();
    const cutoff = new Date('2026-12-16T10:00:00.000Z');

    await settler.expire('tx-1', cutoff);

    expect(repo.finalize).toHaveBeenCalledWith({
      transactionId: 'tx-1',
      status: 'ERROR',
      statusMessage: 'La transacción expiró sin completar el pago.',
      deliveryStatus: 'CANCELLED',
      releaseStock: true,
      onlyIfStaleBefore: cutoff,
    });
  });

  it('close: cierra como ERROR y repone el stock', async () => {
    const { repo, settler } = setup();
    await settler.close('tx-1', 'No se pudo procesar');
    expect(repo.finalize).toHaveBeenCalledWith({
      transactionId: 'tx-1',
      status: 'ERROR',
      statusMessage: 'No se pudo procesar',
      deliveryStatus: 'CANCELLED',
      releaseStock: true,
    });
  });
});

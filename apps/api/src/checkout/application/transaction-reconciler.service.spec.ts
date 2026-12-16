import { Logger } from '@nestjs/common';
import { err, ok } from '../../shared/result';
import {
  checkoutConfig,
  makeDetails,
  makeGateway,
  makeTransactionRepo,
} from '../../testing/checkout.fixtures';
import type { GatewayCharge } from './ports/payment-gateway.port';
import { TransactionReconciler } from './transaction-reconciler.service';
import { TransactionSettler } from './transaction-settler.service';

const charge = (status: GatewayCharge['status']): GatewayCharge => ({
  gatewayTransactionId: 'g-1',
  status,
  statusMessage: null,
});

describe('TransactionReconciler', () => {
  const setup = () => {
    const transactions = makeTransactionRepo();
    const gateway = makeGateway();
    transactions.finalize.mockImplementation(async (cmd) =>
      makeDetails({ transaction: { status: cmd.status, statusMessage: cmd.statusMessage } }),
    );
    const reconciler = new TransactionReconciler(
      transactions,
      gateway,
      checkoutConfig,
      new TransactionSettler(transactions),
    );
    return { transactions, gateway, reconciler };
  };

  // createdAt de los fixtures: 2026-12-16T10:00:00Z; el plazo de expiración son 15 min.
  const at = (isoTime: string) => jest.useFakeTimers().setSystemTime(new Date(isoTime));
  afterEach(() => jest.useRealTimers());

  describe('findExistingCharge', () => {
    it('con id de la pasarela: consulta por id', async () => {
      const { gateway, reconciler } = setup();
      gateway.getCharge.mockResolvedValue(ok(charge('APPROVED')));
      const result = await reconciler.findExistingCharge(
        makeDetails({ transaction: { gatewayTransactionId: 'g-1' } }),
      );
      expect(gateway.getCharge).toHaveBeenCalledWith('g-1');
      expect(result).toEqual(ok(charge('APPROVED')));
    });

    it('sin intento previo: no hay nada que buscar', async () => {
      const { gateway, reconciler } = setup();
      expect(await reconciler.findExistingCharge(makeDetails())).toEqual(ok(null));
      expect(gateway.findByReference).not.toHaveBeenCalled();
    });

    it('intento previo sin id: busca por referencia y registra el id encontrado', async () => {
      const { transactions, gateway, reconciler } = setup();
      gateway.findByReference.mockResolvedValue(ok(charge('PENDING')));
      const result = await reconciler.findExistingCharge(
        makeDetails({ transaction: { chargeAttemptedAt: new Date() } }),
      );
      expect(gateway.findByReference).toHaveBeenCalledWith('ORD-abc');
      expect(transactions.attachGatewayTransaction).toHaveBeenCalledWith('tx-1', 'g-1');
      expect(result).toEqual(ok(charge('PENDING')));
    });

    it('intento previo y la pasarela no tiene cobro: devuelve null sin registrar nada', async () => {
      const { transactions, gateway, reconciler } = setup();
      gateway.findByReference.mockResolvedValue(ok(null));
      const result = await reconciler.findExistingCharge(
        makeDetails({ transaction: { chargeAttemptedAt: new Date() } }),
      );
      expect(result).toEqual(ok(null));
      expect(transactions.attachGatewayTransaction).not.toHaveBeenCalled();
    });

    it('intento previo y la búsqueda falla: propaga el error', async () => {
      const { transactions, gateway, reconciler } = setup();
      gateway.findByReference.mockResolvedValue(err({ kind: 'UNAVAILABLE' }));
      const result = await reconciler.findExistingCharge(
        makeDetails({ transaction: { chargeAttemptedAt: new Date() } }),
      );
      expect(result).toEqual(err({ kind: 'UNAVAILABLE' }));
      expect(transactions.attachGatewayTransaction).not.toHaveBeenCalled();
    });
  });

  describe('reconcile', () => {
    it('una transacción cerrada no se toca', async () => {
      const { gateway, reconciler } = setup();
      const closed = makeDetails({ transaction: { status: 'APPROVED' } });
      expect(await reconciler.reconcile(closed)).toBe(closed);
      expect(gateway.getCharge).not.toHaveBeenCalled();
    });

    it('con cobro en la pasarela: lo aplica (cierra con el resultado real)', async () => {
      const { transactions, gateway, reconciler } = setup();
      gateway.getCharge.mockResolvedValue(ok(charge('APPROVED')));
      const result = await reconciler.reconcile(
        makeDetails({ transaction: { gatewayTransactionId: 'g-1' } }),
      );
      expect(transactions.finalize).toHaveBeenCalledWith(expect.objectContaining({ status: 'APPROVED' }));
      expect(result.transaction.status).toBe('APPROVED');
    });

    it('cobro hallado por referencia tras un intento incierto: lo adopta y cierra', async () => {
      const { transactions, gateway, reconciler } = setup();
      gateway.findByReference.mockResolvedValue(ok(charge('DECLINED')));
      const result = await reconciler.reconcile(
        makeDetails({ transaction: { chargeAttemptedAt: new Date(), stockReserved: true } }),
      );
      expect(transactions.attachGatewayTransaction).toHaveBeenCalledWith('tx-1', 'g-1');
      expect(result.transaction.status).toBe('DECLINED');
    });

    it('si la pasarela no responde devuelve el estado actual sin cerrar y rota el barrido', async () => {
      at('2026-12-16T10:05:00.000Z');
      const { transactions, gateway, reconciler } = setup();
      const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      gateway.getCharge.mockResolvedValue(err({ kind: 'UNAVAILABLE' }));
      const details = makeDetails({ transaction: { gatewayTransactionId: 'g-1' } });

      expect(await reconciler.reconcile(details)).toBe(details);

      expect(transactions.finalize).not.toHaveBeenCalled();
      expect(transactions.markReconcileAttempt).toHaveBeenCalledWith('tx-1');
      expect(logged).not.toHaveBeenCalled();
    });

    it('sin poder verificar durante mucho tiempo: nunca cancela, pero pide revisión manual', async () => {
      at('2026-12-16T12:00:00.000Z'); // 2 h > 4 × 15 min
      const { transactions, gateway, reconciler } = setup();
      const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      gateway.getCharge.mockResolvedValue(err({ kind: 'UNAVAILABLE' }));
      const details = makeDetails({ transaction: { gatewayTransactionId: 'g-1' } });

      expect(await reconciler.reconcile(details)).toBe(details);

      expect(transactions.finalize).not.toHaveBeenCalled();
      expect(logged).toHaveBeenCalledWith(expect.stringContaining('tx-1'));
    });

    it('PENDING reciente sin cobro: no expira todavía', async () => {
      at('2026-12-16T10:05:00.000Z');
      const { transactions, reconciler } = setup();
      const details = makeDetails({ transaction: { stockReserved: true } });
      expect(await reconciler.reconcile(details)).toBe(details);
      expect(transactions.finalize).not.toHaveBeenCalled();
    });

    it('PENDING vencida sin cobro en la pasarela: expira como ERROR y repone el stock', async () => {
      at('2026-12-16T10:20:00.000Z');
      const { transactions, reconciler } = setup();
      const result = await reconciler.reconcile(makeDetails({ transaction: { stockReserved: true } }));
      expect(transactions.finalize).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'ERROR',
          statusMessage: 'La transacción expiró sin completar el pago.',
          deliveryStatus: 'CANCELLED',
          releaseStock: true,
          // Cierre condicional: la base decide, no esta copia posiblemente vieja.
          onlyIfStaleBefore: new Date('2026-12-16T10:05:00.000Z'),
        }),
      );
      expect(result.transaction.status).toBe('ERROR');
    });

    it('si entretanto arrancó un pago, el cierre condicional no cancela y se devuelve el estado real', async () => {
      at('2026-12-16T10:20:00.000Z');
      const { transactions, reconciler } = setup();
      // La base rechaza el cierre (hay un cobro reclamado) y devuelve la fila tal como está.
      transactions.finalize.mockResolvedValue(
        makeDetails({ transaction: { status: 'PENDING', chargeAttemptedAt: new Date() } }),
      );

      const result = await reconciler.reconcile(makeDetails({ transaction: { stockReserved: true } }));

      expect(result.transaction.status).toBe('PENDING');
    });

    it('el plazo de expiración cuenta desde el último intento de cobro', async () => {
      at('2026-12-16T10:20:00.000Z');
      const { transactions, gateway, reconciler } = setup();
      gateway.findByReference.mockResolvedValue(ok(null));
      // Creada hace 20 min pero el último intento fue hace 2: aún no expira.
      const details = makeDetails({
        transaction: { chargeAttemptedAt: new Date('2026-12-16T10:18:00.000Z') },
      });
      expect(await reconciler.reconcile(details)).toBe(details);
      expect(transactions.finalize).not.toHaveBeenCalled();
    });
  });
});

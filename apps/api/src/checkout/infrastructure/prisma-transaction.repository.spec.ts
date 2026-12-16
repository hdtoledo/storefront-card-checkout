import { Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PrismaService } from '../../infrastructure/prisma/prisma.service';
import type { FinalizeCommand, NewCheckout } from '../application/ports/transaction.repository';
import { PrismaTransactionRepository } from './prisma-transaction.repository';

const createdAt = new Date('2026-01-02T03:04:05.000Z');

function buildRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'tx-1',
    reference: 'ORD-abc',
    idempotencyKey: 'key-1',
    productId: 'p-1',
    customerId: 'c-1',
    quantity: 2,
    productAmountCents: 1000,
    baseFeeCents: 100,
    deliveryFeeCents: 200,
    totalCents: 1300,
    status: 'PENDING',
    statusMessage: null,
    gatewayTransactionId: null,
    stockReserved: false,
    chargeAttemptedAt: null,
    version: 0,
    createdAt,
    product: { id: 'p-1', name: 'Camiseta', imageUrl: 'https://example.com/a.png' },
    customer: { id: 'c-1', fullName: 'Ana Pérez', email: 'ana@example.com', phone: '3001112233' },
    delivery: {
      id: 'd-1',
      transactionId: 'tx-1',
      customerId: 'c-1',
      productId: 'p-1',
      quantity: 2,
      address: 'Calle 1 # 2-3',
      city: 'Bogotá',
      region: 'Cundinamarca',
      phone: '3009998877',
      status: 'AWAITING_PAYMENT',
    },
    ...overrides,
  };
}

const expectedDetails = {
  transaction: {
    id: 'tx-1',
    reference: 'ORD-abc',
    productId: 'p-1',
    customerId: 'c-1',
    quantity: 2,
    productAmountCents: 1000,
    baseFeeCents: 100,
    deliveryFeeCents: 200,
    totalCents: 1300,
    status: 'PENDING',
    statusMessage: null,
    gatewayTransactionId: null,
    stockReserved: false,
    chargeAttemptedAt: null,
    createdAt,
  },
  customer: { id: 'c-1', fullName: 'Ana Pérez', email: 'ana@example.com', phone: '3001112233' },
  delivery: {
    id: 'd-1',
    transactionId: 'tx-1',
    productId: 'p-1',
    quantity: 2,
    address: 'Calle 1 # 2-3',
    city: 'Bogotá',
    region: 'Cundinamarca',
    phone: '3009998877',
    status: 'AWAITING_PAYMENT',
  },
  product: { id: 'p-1', name: 'Camiseta', imageUrl: 'https://example.com/a.png' },
};

const checkout: NewCheckout = {
  idempotencyKey: 'key-1',
  reference: 'ORD-abc',
  productId: 'p-1',
  quantity: 2,
  amounts: { productAmountCents: 1000, baseFeeCents: 100, deliveryFeeCents: 200, totalCents: 1300 },
  customer: { fullName: 'Ana Pérez', email: 'ana@example.com', phone: '3001112233' },
  delivery: { address: 'Calle 1 # 2-3', city: 'Bogotá', region: 'Cundinamarca', phone: '3009998877' },
};

const p2002 = () => new Prisma.PrismaClientKnownRequestError('x', { code: 'P2002', clientVersion: '6' });

describe('PrismaTransactionRepository', () => {
  const tx = {
    customer: { create: jest.fn() },
    transaction: {
      create: jest.fn(),
      updateMany: jest.fn(),
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      update: jest.fn(),
    },
    product: { updateMany: jest.fn(), update: jest.fn() },
    delivery: { update: jest.fn() },
  };
  const prisma = {
    $transaction: jest.fn((cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    // Lecturas fuera de la transacción interactiva.
    transaction: { findUnique: jest.fn(), findMany: jest.fn(), updateMany: jest.fn() },
  };
  const repository = new PrismaTransactionRepository(prisma as unknown as PrismaService);

  beforeEach(() => jest.clearAllMocks());

  describe('createIfAbsent', () => {
    it('devuelve la existente sin abrir transacción', async () => {
      prisma.transaction.findUnique.mockResolvedValue(buildRow());

      const result = await repository.createIfAbsent(checkout);

      expect(result).toEqual({ details: expectedDetails, created: false });
      expect(prisma.transaction.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { idempotencyKey: 'key-1' } }),
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('crea cliente, transacción y entrega anidada', async () => {
      prisma.transaction.findUnique.mockResolvedValue(null);
      tx.customer.create.mockResolvedValue({ id: 'c-1' });
      tx.transaction.create.mockResolvedValue(buildRow());

      const result = await repository.createIfAbsent(checkout);

      expect(result).toEqual({ details: expectedDetails, created: true });
      expect(tx.customer.create).toHaveBeenCalledWith({ data: checkout.customer });
      expect(tx.transaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            idempotencyKey: 'key-1',
            customerId: 'c-1',
            totalCents: 1300,
            delivery: {
              create: expect.objectContaining({ customerId: 'c-1', productId: 'p-1', city: 'Bogotá' }),
            },
          }),
        }),
      );
    });

    it('ante P2002 devuelve la transacción ganadora', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(buildRow());
      tx.customer.create.mockResolvedValue({ id: 'c-1' });
      tx.transaction.create.mockRejectedValue(p2002());

      await expect(repository.createIfAbsent(checkout)).resolves.toEqual({
        details: expectedDetails,
        created: false,
      });
    });

    it('ante P2002 sin ganadora relanza el error', async () => {
      const error = p2002();
      prisma.transaction.findUnique.mockResolvedValue(null);
      tx.customer.create.mockResolvedValue({ id: 'c-1' });
      tx.transaction.create.mockRejectedValue(error);

      await expect(repository.createIfAbsent(checkout)).rejects.toBe(error);
    });

    it('relanza errores que no son P2002', async () => {
      const error = new Error('db caída');
      prisma.transaction.findUnique.mockResolvedValue(null);
      tx.customer.create.mockRejectedValue(error);

      await expect(repository.createIfAbsent(checkout)).rejects.toBe(error);
    });

    it('relanza un error de Prisma con otro código', async () => {
      const error = new Prisma.PrismaClientKnownRequestError('x', { code: 'P2003', clientVersion: '6' });
      prisma.transaction.findUnique.mockResolvedValue(null);
      tx.customer.create.mockRejectedValue(error);

      await expect(repository.createIfAbsent(checkout)).rejects.toBe(error);
    });
  });

  describe('findById', () => {
    it('devuelve null si no existe', async () => {
      prisma.transaction.findUnique.mockResolvedValue(null);

      await expect(repository.findById('tx-1')).resolves.toBeNull();
    });

    it('mapea la fila a TransactionDetails sin campos internos', async () => {
      prisma.transaction.findUnique.mockResolvedValue(buildRow());

      const details = await repository.findById('tx-1');

      expect(details).toEqual(expectedDetails);
      expect(details?.transaction).not.toHaveProperty('idempotencyKey');
      expect(details?.transaction).not.toHaveProperty('version');
    });

    it('lanza Error si la fila no tiene entrega', async () => {
      prisma.transaction.findUnique.mockResolvedValue(buildRow({ delivery: null }));

      await expect(repository.findById('tx-1')).rejects.toThrow('no tiene entrega asociada');
    });
  });

  describe('findByIdempotencyKey', () => {
    it('devuelve null si no existe', async () => {
      prisma.transaction.findUnique.mockResolvedValue(null);

      await expect(repository.findByIdempotencyKey('key-1')).resolves.toBeNull();
    });

    it('mapea la fila existente', async () => {
      prisma.transaction.findUnique.mockResolvedValue(buildRow());

      await expect(repository.findByIdempotencyKey('key-1')).resolves.toEqual(expectedDetails);
    });
  });

  describe('findStale', () => {
    it('lista PENDING anteriores al umbral, ordenadas y acotadas', async () => {
      const olderThan = new Date('2026-01-01T00:00:00.000Z');
      prisma.transaction.findMany.mockResolvedValue([buildRow(), buildRow({ id: 'tx-2' })]);

      const result = await repository.findStale(olderThan, 25);

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual(expectedDetails);
      expect(prisma.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { status: 'PENDING', createdAt: { lt: olderThan } },
          orderBy: { updatedAt: 'asc' },
          take: 25,
        }),
      );
    });

    it('devuelve arreglo vacío si no hay filas', async () => {
      prisma.transaction.findMany.mockResolvedValue([]);

      await expect(repository.findStale(new Date(), 10)).resolves.toEqual([]);
    });
  });

  describe('markReconcileAttempt', () => {
    it('toca updatedAt solo de transacciones PENDING', async () => {
      prisma.transaction.updateMany.mockResolvedValue({ count: 1 });

      await expect(repository.markReconcileAttempt('tx-1')).resolves.toBeUndefined();
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: 'tx-1', status: 'PENDING' },
        data: { updatedAt: expect.any(Date) },
      });
    });
  });

  describe('claimCharge', () => {
    const staleBefore = new Date('2026-01-01T00:00:00.000Z');

    it('count 1 -> true y filtra por sin intento o intento vencido', async () => {
      prisma.transaction.updateMany.mockResolvedValue({ count: 1 });

      await expect(repository.claimCharge('tx-1', staleBefore)).resolves.toBe(true);
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'tx-1',
          status: 'PENDING',
          OR: [{ chargeAttemptedAt: null }, { chargeAttemptedAt: { lt: staleBefore } }],
        },
        data: { chargeAttemptedAt: expect.any(Date), version: { increment: 1 } },
      });
    });

    it('count 0 -> false', async () => {
      prisma.transaction.updateMany.mockResolvedValue({ count: 0 });

      await expect(repository.claimCharge('tx-1', staleBefore)).resolves.toBe(false);
    });
  });

  describe('reserveStock', () => {
    it('reclama y descuenta stock -> true', async () => {
      tx.transaction.updateMany.mockResolvedValue({ count: 1 });
      tx.transaction.findUniqueOrThrow.mockResolvedValue({ productId: 'p-1', quantity: 2 });
      tx.product.updateMany.mockResolvedValue({ count: 1 });

      await expect(repository.reserveStock('tx-1')).resolves.toBe(true);
      expect(tx.product.updateMany).toHaveBeenCalledWith({
        where: { id: 'p-1', stock: { gte: 2 } },
        data: { stock: { decrement: 2 } },
      });
    });

    it('sin stock suficiente -> false', async () => {
      tx.transaction.updateMany.mockResolvedValue({ count: 1 });
      tx.transaction.findUniqueOrThrow.mockResolvedValue({ productId: 'p-1', quantity: 2 });
      tx.product.updateMany.mockResolvedValue({ count: 0 });

      await expect(repository.reserveStock('tx-1')).resolves.toBe(false);
    });

    it('ya reservada por otra solicitud -> true', async () => {
      tx.transaction.updateMany.mockResolvedValue({ count: 0 });
      tx.transaction.findUnique.mockResolvedValue({ stockReserved: true });

      await expect(repository.reserveStock('tx-1')).resolves.toBe(true);
      expect(tx.product.updateMany).not.toHaveBeenCalled();
    });

    it('no reclamable y sin reserva -> false', async () => {
      tx.transaction.updateMany.mockResolvedValue({ count: 0 });
      tx.transaction.findUnique.mockResolvedValue({ stockReserved: false });

      await expect(repository.reserveStock('tx-1')).resolves.toBe(false);
    });

    it('transacción inexistente -> false', async () => {
      tx.transaction.updateMany.mockResolvedValue({ count: 0 });
      tx.transaction.findUnique.mockResolvedValue(null);

      await expect(repository.reserveStock('tx-1')).resolves.toBe(false);
    });

    it('relanza otros errores', async () => {
      const error = new Error('deadlock');
      tx.transaction.updateMany.mockRejectedValue(error);

      await expect(repository.reserveStock('tx-1')).rejects.toBe(error);
    });
  });

  describe('attachGatewayTransaction', () => {
    it('asocia solo si aún no hay id de pasarela', async () => {
      prisma.transaction.updateMany.mockResolvedValue({ count: 1 });

      await repository.attachGatewayTransaction('tx-1', 'g-1');

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: 'tx-1', gatewayTransactionId: null },
        data: { gatewayTransactionId: 'g-1' },
      });
    });
  });

  describe('finalize', () => {
    const command: FinalizeCommand = {
      transactionId: 'tx-1',
      status: 'APPROVED',
      statusMessage: 'ok',
      deliveryStatus: 'READY_TO_SHIP',
      releaseStock: false,
    };
    let errorSpy: jest.SpyInstance;

    beforeEach(() => {
      tx.transaction.findUnique.mockReset();
      errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => errorSpy.mockRestore());

    it('si ya estaba cerrada no toca entrega ni stock y devuelve el estado actual', async () => {
      tx.transaction.updateMany.mockResolvedValue({ count: 0 });
      tx.transaction.findUnique.mockResolvedValue({ status: 'APPROVED', gatewayTransactionId: 'g-1' });
      prisma.transaction.findUnique.mockResolvedValue(buildRow({ status: 'APPROVED' }));

      const details = await repository.finalize(command);

      expect(details.transaction.status).toBe('APPROVED');
      expect(tx.delivery.update).not.toHaveBeenCalled();
      expect(tx.product.update).not.toHaveBeenCalled();
      expect(tx.transaction.update).not.toHaveBeenCalled();
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('sin onlyIfStaleBefore el where es exactamente {id, status}', async () => {
      tx.transaction.updateMany.mockResolvedValue({ count: 1 });
      prisma.transaction.findUnique.mockResolvedValue(buildRow({ status: 'APPROVED' }));

      await repository.finalize(command);

      expect(tx.transaction.updateMany.mock.calls[0]?.[0].where).toEqual({ id: 'tx-1', status: 'PENDING' });
    });

    it('con onlyIfStaleBefore exige sin cobro registrado y sin intento reciente', async () => {
      const cutoff = new Date('2026-01-01T00:00:00.000Z');
      tx.transaction.updateMany.mockResolvedValue({ count: 1 });
      prisma.transaction.findUnique.mockResolvedValue(buildRow({ status: 'ERROR' }));

      await repository.finalize({
        ...command,
        status: 'ERROR',
        deliveryStatus: 'CANCELLED',
        onlyIfStaleBefore: cutoff,
      });

      expect(tx.transaction.updateMany.mock.calls[0]?.[0].where).toEqual({
        id: 'tx-1',
        status: 'PENDING',
        gatewayTransactionId: null,
        OR: [
          { chargeAttemptedAt: null, createdAt: { lt: cutoff } },
          { chargeAttemptedAt: { lt: cutoff } },
        ],
      });
    });

    it.each([
      ['con id de pasarela', 'g-7', 'gatewayTransactionId=g-7'],
      ['sin id de pasarela', null, 'gatewayTransactionId=n/d'],
    ])('APPROVED tardío sobre fila ERROR registra el error %s', async (_label, gatewayId, fragment) => {
      tx.transaction.updateMany.mockResolvedValue({ count: 0 });
      tx.transaction.findUnique.mockResolvedValue({ status: 'ERROR', gatewayTransactionId: gatewayId });
      prisma.transaction.findUnique.mockResolvedValue(buildRow({ status: 'ERROR' }));

      await repository.finalize(command);

      expect(tx.transaction.findUnique).toHaveBeenCalledWith({
        where: { id: 'tx-1' },
        select: { status: true, gatewayTransactionId: true },
      });
      expect(errorSpy).toHaveBeenCalledTimes(1);
      const message = String(errorSpy.mock.calls[0]?.[0]);
      expect(message).toContain('transactionId=tx-1');
      expect(message).toContain(fragment);
      expect(tx.delivery.update).not.toHaveBeenCalled();
      expect(tx.product.update).not.toHaveBeenCalled();
    });

    it('APPROVED con count 0 y fila inexistente no registra nada', async () => {
      tx.transaction.updateMany.mockResolvedValue({ count: 0 });
      tx.transaction.findUnique.mockResolvedValue(null);
      prisma.transaction.findUnique.mockResolvedValue(buildRow());

      await repository.finalize(command);

      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('DECLINED con count 0 no consulta la fila ni registra', async () => {
      tx.transaction.updateMany.mockResolvedValue({ count: 0 });
      prisma.transaction.findUnique.mockResolvedValue(buildRow({ status: 'APPROVED' }));

      await repository.finalize({ ...command, status: 'DECLINED', deliveryStatus: 'CANCELLED' });

      expect(tx.transaction.findUnique).not.toHaveBeenCalled();
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('cierre sin liberar stock actualiza la entrega y no toca el producto', async () => {
      tx.transaction.updateMany.mockResolvedValue({ count: 1 });
      prisma.transaction.findUnique.mockResolvedValue(buildRow({ status: 'APPROVED' }));

      await repository.finalize(command);

      expect(tx.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: 'tx-1', status: 'PENDING' },
        data: { status: 'APPROVED', statusMessage: 'ok', version: { increment: 1 } },
      });
      expect(tx.delivery.update).toHaveBeenCalledWith({
        where: { transactionId: 'tx-1' },
        data: { status: 'READY_TO_SHIP' },
      });
      expect(tx.product.update).not.toHaveBeenCalled();
      expect(tx.transaction.findUniqueOrThrow).not.toHaveBeenCalled();
    });

    it('liberar con stock reservado devuelve el stock y limpia la marca', async () => {
      tx.transaction.updateMany.mockResolvedValue({ count: 1 });
      tx.transaction.findUniqueOrThrow.mockResolvedValue({
        productId: 'p-1',
        quantity: 2,
        stockReserved: true,
      });
      prisma.transaction.findUnique.mockResolvedValue(buildRow({ status: 'DECLINED' }));

      await repository.finalize({
        ...command,
        status: 'DECLINED',
        deliveryStatus: 'CANCELLED',
        releaseStock: true,
      });

      expect(tx.product.update).toHaveBeenCalledWith({
        where: { id: 'p-1' },
        data: { stock: { increment: 2 } },
      });
      expect(tx.transaction.update).toHaveBeenCalledWith({
        where: { id: 'tx-1' },
        data: { stockReserved: false },
      });
    });

    it('liberar sin stock reservado no incrementa', async () => {
      tx.transaction.updateMany.mockResolvedValue({ count: 1 });
      tx.transaction.findUniqueOrThrow.mockResolvedValue({
        productId: 'p-1',
        quantity: 2,
        stockReserved: false,
      });
      prisma.transaction.findUnique.mockResolvedValue(buildRow({ status: 'ERROR' }));

      await repository.finalize({ ...command, status: 'ERROR', deliveryStatus: 'CANCELLED', releaseStock: true });

      expect(tx.product.update).not.toHaveBeenCalled();
      expect(tx.transaction.update).not.toHaveBeenCalled();
    });

    it('lanza Error si la transacción ya no existe al releerla', async () => {
      tx.transaction.updateMany.mockResolvedValue({ count: 0 });
      prisma.transaction.findUnique.mockResolvedValue(null);

      await expect(repository.finalize(command)).rejects.toThrow('no existe');
    });
  });
});

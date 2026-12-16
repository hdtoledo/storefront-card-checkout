import { HttpException } from '@nestjs/common';
import { err, ok } from '../../shared/result';
import type { GetTransactionUseCase } from '../application/get-transaction.use-case';
import type { TransactionDetails } from '../domain/transaction';
import { DeliveriesController } from './deliveries.controller';
import { toDeliveryView } from './transaction.view';

const details: TransactionDetails = {
  transaction: {
    id: 'tx-1',
    reference: 'ORD-abc',
    productId: 'p-1',
    customerId: 'c-1',
    quantity: 1,
    productAmountCents: 100,
    baseFeeCents: 10,
    deliveryFeeCents: 20,
    totalCents: 130,
    status: 'APPROVED',
    statusMessage: null,
    gatewayTransactionId: 'g-1',
    stockReserved: true,
    chargeAttemptedAt: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
  },
  customer: { id: 'c-1', fullName: 'Ana Pérez', email: 'ana@example.com', phone: '3001112233' },
  delivery: {
    id: 'd-1',
    transactionId: 'tx-1',
    productId: 'p-1',
    quantity: 1,
    address: 'Calle 1 # 2-3',
    city: 'Bogotá',
    region: 'Cundinamarca',
    phone: '3001112233',
    status: 'READY_TO_SHIP',
  },
  product: { id: 'p-1', name: 'Camiseta', imageUrl: 'https://example.com/a.png' },
};

describe('DeliveriesController', () => {
  const get = { execute: jest.fn() };
  const controller = new DeliveriesController(get as unknown as GetTransactionUseCase);

  beforeEach(() => jest.clearAllMocks());

  it('devuelve la vista de la entrega de la transacción', async () => {
    get.execute.mockResolvedValue(ok(details));

    await expect(controller.byTransaction('tx-1')).resolves.toEqual(toDeliveryView(details));
    expect(get.execute).toHaveBeenCalledWith('tx-1');
  });

  it('lanza 404 si la transacción no existe', async () => {
    get.execute.mockResolvedValue(err({ code: 'TRANSACTION_NOT_FOUND' }));

    const error = await controller.byTransaction('tx-1').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(404);
  });
});

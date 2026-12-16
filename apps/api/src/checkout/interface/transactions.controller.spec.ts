import { BadRequestException, HttpException } from '@nestjs/common';
import type { Response } from 'express';
import { err, ok } from '../../shared/result';
import type { CreateTransactionUseCase } from '../application/create-transaction.use-case';
import type { GetTransactionUseCase } from '../application/get-transaction.use-case';
import type { PayTransactionUseCase } from '../application/pay-transaction.use-case';
import type { TransactionDetails } from '../domain/transaction';
import type { CreateTransactionDto } from './transaction.dto';
import { TransactionsController } from './transactions.controller';
import { toTransactionView } from './transaction.view';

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
    status: 'PENDING',
    statusMessage: null,
    gatewayTransactionId: null,
    stockReserved: false,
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
    status: 'AWAITING_PAYMENT',
  },
  product: { id: 'p-1', name: 'Camiseta', imageUrl: 'https://example.com/a.png' },
};

const body: CreateTransactionDto = {
  productId: '5b1f5c0e-6d0a-4b57-9d0b-1f7d7f0a1a11',
  quantity: 1,
  customer: { fullName: 'Ana Pérez', email: 'ana@example.com', phone: '3001112233' },
  delivery: { address: 'Calle 1 # 2-3', city: 'Bogotá', region: 'Cundinamarca', phone: '3001112233' },
};

const KEY = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d';

describe('TransactionsController', () => {
  const create = { execute: jest.fn() };
  const pay = { execute: jest.fn() };
  const get = { execute: jest.fn() };
  const controller = new TransactionsController(
    create as unknown as CreateTransactionUseCase,
    pay as unknown as PayTransactionUseCase,
    get as unknown as GetTransactionUseCase,
  );
  const status = jest.fn();
  const response = { status } as unknown as Response;

  beforeEach(() => jest.clearAllMocks());

  describe('create', () => {
    it('responde 201 cuando la transacción es nueva y envía la clave al caso de uso', async () => {
      create.execute.mockResolvedValue(ok({ details, created: true }));

      const view = await controller.create(KEY, body, response);

      expect(view).toEqual(toTransactionView(details));
      expect(status).toHaveBeenCalledWith(201);
      expect(create.execute).toHaveBeenCalledWith({ idempotencyKey: KEY, ...body });
    });

    it('responde 200 cuando la transacción ya existía', async () => {
      create.execute.mockResolvedValue(ok({ details, created: false }));

      await controller.create(KEY, body, response);

      expect(status).toHaveBeenCalledWith(200);
    });

    it.each([undefined, 'no-uuid', 123])('lanza VALIDATION_ERROR con la clave %p', async (raw) => {
      const error = await controller.create(raw, body, response).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({ code: 'VALIDATION_ERROR' });
      expect(create.execute).not.toHaveBeenCalled();
    });

    it('traduce un err a HttpException sin fijar status', async () => {
      create.execute.mockResolvedValue(err({ code: 'OUT_OF_STOCK' }));

      const error = await controller.create(KEY, body, response).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(409);
      expect(status).not.toHaveBeenCalled();
    });
  });

  describe('pay', () => {
    it('devuelve la vista de la transacción', async () => {
      pay.execute.mockResolvedValue(ok(details));

      const view = await controller.pay('tx-1', { cardToken: 'tok_stagtest_abc123', installments: 3 });

      expect(view).toEqual(toTransactionView(details));
      expect(pay.execute).toHaveBeenCalledWith({
        transactionId: 'tx-1',
        cardToken: 'tok_stagtest_abc123',
        installments: 3,
      });
    });

    it('traduce un err a HttpException', async () => {
      pay.execute.mockResolvedValue(err({ code: 'PAYMENT_PROVIDER_UNAVAILABLE' }));

      const error = await controller
        .pay('tx-1', { cardToken: 'tok_stagtest_abc123', installments: 1 })
        .catch((e: unknown) => e);

      expect((error as HttpException).getStatus()).toBe(502);
    });
  });

  describe('detail', () => {
    it('devuelve la vista', async () => {
      get.execute.mockResolvedValue(ok(details));

      await expect(controller.detail('tx-1')).resolves.toEqual(toTransactionView(details));
      expect(get.execute).toHaveBeenCalledWith('tx-1');
    });

    it('lanza 404 si no existe', async () => {
      get.execute.mockResolvedValue(err({ code: 'TRANSACTION_NOT_FOUND' }));

      const error = await controller.detail('tx-1').catch((e: unknown) => e);

      expect((error as HttpException).getStatus()).toBe(404);
      expect((error as HttpException).getResponse()).toEqual({ code: 'TRANSACTION_NOT_FOUND' });
    });
  });
});

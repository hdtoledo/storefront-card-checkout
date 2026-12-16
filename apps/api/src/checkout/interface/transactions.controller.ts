import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { unwrapResult } from '../../common/http/unwrap-result';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CreateTransactionUseCase } from '../application/create-transaction.use-case';
import { GetTransactionUseCase } from '../application/get-transaction.use-case';
import { PayTransactionUseCase } from '../application/pay-transaction.use-case';
import {
  createTransactionSchema,
  idempotencyKeySchema,
  payTransactionSchema,
  type CreateTransactionDto,
  type PayTransactionDto,
} from './transaction.dto';
import { toTransactionView, type TransactionView } from './transaction.view';

// Escrituras de dinero: límite más estricto que el global (60/min).
const WRITE_LIMIT = { default: { limit: 10, ttl: 60_000 } };

const idempotencyKeyPipe = new ZodValidationPipe(idempotencyKeySchema);

@Controller('transactions')
export class TransactionsController {
  constructor(
    private readonly createTransaction: CreateTransactionUseCase,
    private readonly payTransaction: PayTransactionUseCase,
    private readonly getTransaction: GetTransactionUseCase,
  ) {}

  /** Crea la transacción PENDING. Idempotente por `Idempotency-Key`: reintentar devuelve la misma. */
  @Post()
  @Throttle(WRITE_LIMIT)
  async create(
    @Headers('idempotency-key') rawIdempotencyKey: unknown,
    @Body(new ZodValidationPipe(createTransactionSchema)) body: CreateTransactionDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<TransactionView> {
    const idempotencyKey = idempotencyKeyPipe.transform(rawIdempotencyKey);
    const { details, created } = unwrapResult(
      await this.createTransaction.execute({ idempotencyKey, ...body }),
    );
    response.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return toTransactionView(details);
  }

  /** Cobra con el token de tarjeta y devuelve el resultado (o PENDING si la pasarela aún procesa). */
  @Post(':id/payment')
  @HttpCode(HttpStatus.OK)
  @Throttle(WRITE_LIMIT)
  async pay(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(payTransactionSchema)) body: PayTransactionDto,
  ): Promise<TransactionView> {
    const details = unwrapResult(await this.payTransaction.execute({ transactionId: id, ...body }));
    return toTransactionView(details);
  }

  @Get(':id')
  async detail(@Param('id', new ParseUUIDPipe()) id: string): Promise<TransactionView> {
    return toTransactionView(unwrapResult(await this.getTransaction.execute(id)));
  }
}

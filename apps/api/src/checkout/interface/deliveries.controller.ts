import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { unwrapResult } from '../../common/http/unwrap-result';
import { GetTransactionUseCase } from '../application/get-transaction.use-case';
import { toDeliveryView, type DeliveryView } from './transaction.view';

@Controller('deliveries')
export class DeliveriesController {
  constructor(private readonly getTransaction: GetTransactionUseCase) {}

  /** Entrega asociada a una transacción (se identifica por el id de la transacción). */
  @Get('by-transaction/:transactionId')
  async byTransaction(
    @Param('transactionId', new ParseUUIDPipe()) transactionId: string,
  ): Promise<DeliveryView> {
    return toDeliveryView(unwrapResult(await this.getTransaction.execute(transactionId)));
  }
}

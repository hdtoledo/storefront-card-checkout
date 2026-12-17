import { Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';
import { unwrapResult } from '../../common/http/unwrap-result';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { GetQuoteUseCase, type Quote } from '../application/get-quote.use-case';
import { MAX_QUANTITY } from '../domain/money';

export const quoteQuerySchema = z.strictObject({
  productId: z.uuid(),
  quantity: z.coerce.number().int().min(1).max(MAX_QUANTITY),
});

type QuoteQuery = z.infer<typeof quoteQuerySchema>;

@Controller('quotes')
export class QuotesController {
  constructor(private readonly getQuote: GetQuoteUseCase) {}

  /** Montos del resumen de pago, calculados en el servidor. */
  @Get()
  async quote(@Query(new ZodValidationPipe(quoteQuerySchema)) query: QuoteQuery): Promise<Quote> {
    return unwrapResult(await this.getQuote.execute(query.productId, query.quantity));
  }
}

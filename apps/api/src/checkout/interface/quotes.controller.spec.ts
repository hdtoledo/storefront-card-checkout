import { BadRequestException, HttpException } from '@nestjs/common';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { err, ok } from '../../shared/result';
import type { GetQuoteUseCase, Quote } from '../application/get-quote.use-case';
import { QuotesController, quoteQuerySchema } from './quotes.controller';

const PRODUCT_ID = '5b1f5c0e-6d0a-4b57-9d0b-1f7d7f0a1a11';

const quote: Quote = {
  product: { id: PRODUCT_ID, name: 'Teclado', imageUrl: '/products/keyboard.svg', priceCents: 1_000_000, stock: 5 },
  quantity: 2,
  amounts: { productAmountCents: 2_000_000, baseFeeCents: 300_000, deliveryFeeCents: 800_000, totalCents: 3_100_000 },
};

describe('QuotesController', () => {
  const getQuote = { execute: jest.fn() };
  const controller = new QuotesController(getQuote as unknown as GetQuoteUseCase);

  beforeEach(() => jest.clearAllMocks());

  it('devuelve la cotización', async () => {
    getQuote.execute.mockResolvedValue(ok(quote));

    await expect(controller.quote({ productId: PRODUCT_ID, quantity: 2 })).resolves.toEqual(quote);
    expect(getQuote.execute).toHaveBeenCalledWith(PRODUCT_ID, 2);
  });

  it.each([
    ['PRODUCT_NOT_FOUND', 404],
    ['OUT_OF_STOCK', 409],
  ])('traduce %s a HttpException %i', async (code, status) => {
    getQuote.execute.mockResolvedValue(err({ code }));

    const error = await controller.quote({ productId: PRODUCT_ID, quantity: 2 }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(status);
    expect((error as HttpException).getResponse()).toEqual({ code });
  });
});

describe('quoteQuerySchema', () => {
  it('acepta una consulta válida y coacciona la cantidad a número', () => {
    expect(quoteQuerySchema.parse({ productId: PRODUCT_ID, quantity: '2' })).toEqual({
      productId: PRODUCT_ID,
      quantity: 2,
    });
  });

  it.each([
    ['cantidad 0', { productId: PRODUCT_ID, quantity: '0' }],
    ['cantidad 11', { productId: PRODUCT_ID, quantity: '11' }],
    ['cantidad no numérica', { productId: PRODUCT_ID, quantity: 'abc' }],
    ['cantidad decimal', { productId: PRODUCT_ID, quantity: '1.5' }],
    ['productId no uuid', { productId: 'product-1', quantity: '2' }],
    ['claves extra', { productId: PRODUCT_ID, quantity: '2', extra: 'x' }],
  ])('rechaza %s', (_name, input) => {
    expect(quoteQuerySchema.safeParse(input).success).toBe(false);
  });

  it('el pipe lanza BadRequestException con VALIDATION_ERROR', () => {
    const pipe = new ZodValidationPipe(quoteQuerySchema);

    let error: unknown;
    try {
      pipe.transform({ productId: 'x', quantity: '0' });
    } catch (e: unknown) {
      error = e;
    }

    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});

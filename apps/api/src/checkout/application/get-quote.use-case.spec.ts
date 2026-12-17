import { checkoutConfig, makeProduct, makeProductRepo } from '../../testing/checkout.fixtures';
import { GetQuoteUseCase } from './get-quote.use-case';

describe('GetQuoteUseCase', () => {
  const products = makeProductRepo();
  const useCase = new GetQuoteUseCase(products, checkoutConfig);

  beforeEach(() => jest.clearAllMocks());

  it('devuelve PRODUCT_NOT_FOUND si el producto no existe', async () => {
    products.findById.mockResolvedValue(null);

    await expect(useCase.execute('product-1', 1)).resolves.toEqual({
      ok: false,
      error: { code: 'PRODUCT_NOT_FOUND' },
    });
  });

  it('devuelve OUT_OF_STOCK si el stock no alcanza', async () => {
    products.findById.mockResolvedValue(makeProduct({ stock: 1 }));

    await expect(useCase.execute('product-1', 2)).resolves.toEqual({
      ok: false,
      error: { code: 'OUT_OF_STOCK' },
    });
  });

  it.each([0, 11])('devuelve INVALID_QUANTITY con cantidad %p', async (quantity) => {
    products.findById.mockResolvedValue(makeProduct({ stock: 100 }));

    await expect(useCase.execute('product-1', quantity)).resolves.toEqual({
      ok: false,
      error: { code: 'INVALID_QUANTITY' },
    });
  });

  it('devuelve AMOUNT_TOO_LARGE si el total desborda', async () => {
    products.findById.mockResolvedValue(makeProduct({ priceCents: 1_500_000_000 }));

    await expect(useCase.execute('product-1', 2)).resolves.toEqual({
      ok: false,
      error: { code: 'AMOUNT_TOO_LARGE' },
    });
  });

  it('cotiza producto, tarifas y total sin exponer otros campos', async () => {
    products.findById.mockResolvedValue(makeProduct({ priceCents: 1_000_000 }));

    const result = await useCase.execute('product-1', 2);

    expect(products.findById).toHaveBeenCalledWith('product-1');
    expect(result).toEqual({
      ok: true,
      value: {
        product: {
          id: 'product-1',
          name: 'Teclado',
          imageUrl: '/products/keyboard.svg',
          priceCents: 1_000_000,
          stock: 5,
        },
        quantity: 2,
        amounts: {
          productAmountCents: 2_000_000,
          baseFeeCents: 300_000,
          deliveryFeeCents: 800_000,
          totalCents: 3_100_000,
        },
      },
    });
    if (result.ok) expect(result.value.product).not.toHaveProperty('description');
  });
});

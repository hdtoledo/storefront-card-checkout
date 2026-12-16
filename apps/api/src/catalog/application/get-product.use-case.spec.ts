import type { Product } from '../domain/product';
import { GetProductUseCase } from './get-product.use-case';
import type { ProductRepository } from './ports/product.repository';

const product: Product = {
  id: '5b1f5c0e-6d0a-4b57-9d0b-1f7d7f0a1a11',
  name: 'Camiseta',
  description: 'Algodón',
  priceCents: 5_000_000,
  stock: 4,
  imageUrl: 'https://example.com/a.png',
};

describe('GetProductUseCase', () => {
  const repository = { list: jest.fn(), findById: jest.fn() } as jest.Mocked<ProductRepository>;
  const useCase = new GetProductUseCase(repository);

  beforeEach(() => jest.clearAllMocks());

  it('devuelve ok(producto) cuando existe', async () => {
    repository.findById.mockResolvedValue(product);

    const result = await useCase.execute(product.id);

    expect(result).toEqual({ ok: true, value: product });
    expect(repository.findById).toHaveBeenCalledWith(product.id);
  });

  it('devuelve err PRODUCT_NOT_FOUND cuando no existe', async () => {
    repository.findById.mockResolvedValue(null);

    const result = await useCase.execute('x');

    expect(result).toEqual({ ok: false, error: { code: 'PRODUCT_NOT_FOUND' } });
  });
});

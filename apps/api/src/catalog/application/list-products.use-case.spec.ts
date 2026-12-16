import type { Product } from '../domain/product';
import { ListProductsUseCase } from './list-products.use-case';
import type { ProductRepository } from './ports/product.repository';

describe('ListProductsUseCase', () => {
  const repository = { list: jest.fn(), findById: jest.fn() } as jest.Mocked<ProductRepository>;
  const useCase = new ListProductsUseCase(repository);

  it('devuelve ok con la lista del repositorio', async () => {
    const products: Product[] = [
      { id: '1', name: 'A', description: 'd', priceCents: 100, stock: 1, imageUrl: 'u' },
    ];
    repository.list.mockResolvedValue(products);

    await expect(useCase.execute()).resolves.toEqual({ ok: true, value: products });
  });

  it('devuelve ok con lista vacía', async () => {
    repository.list.mockResolvedValue([]);

    await expect(useCase.execute()).resolves.toEqual({ ok: true, value: [] });
  });
});

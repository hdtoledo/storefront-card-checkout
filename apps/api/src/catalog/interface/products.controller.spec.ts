import { HttpException } from '@nestjs/common';
import { err, ok } from '../../shared/result';
import type { GetProductUseCase } from '../application/get-product.use-case';
import type { ListProductsUseCase } from '../application/list-products.use-case';
import type { Product } from '../domain/product';
import { ProductsController } from './products.controller';

const product: Product = {
  id: '5b1f5c0e-6d0a-4b57-9d0b-1f7d7f0a1a11',
  name: 'Camiseta',
  description: 'Algodón',
  priceCents: 5_000_000,
  stock: 4,
  imageUrl: 'https://example.com/a.png',
};

describe('ProductsController', () => {
  const list = { execute: jest.fn() };
  const get = { execute: jest.fn() };
  const controller = new ProductsController(
    list as unknown as ListProductsUseCase,
    get as unknown as GetProductUseCase,
  );

  beforeEach(() => jest.clearAllMocks());

  it('list devuelve el arreglo de productos', async () => {
    list.execute.mockResolvedValue(ok([product]));

    await expect(controller.list()).resolves.toEqual([product]);
  });

  it('detail devuelve el producto', async () => {
    get.execute.mockResolvedValue(ok(product));

    await expect(controller.detail(product.id)).resolves.toEqual(product);
    expect(get.execute).toHaveBeenCalledWith(product.id);
  });

  it('detail lanza 404 PRODUCT_NOT_FOUND cuando el caso de uso falla', async () => {
    get.execute.mockResolvedValue(err({ code: 'PRODUCT_NOT_FOUND' }));

    const error = await controller.detail(product.id).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(404);
    expect((error as HttpException).getResponse()).toEqual({ code: 'PRODUCT_NOT_FOUND' });
  });
});

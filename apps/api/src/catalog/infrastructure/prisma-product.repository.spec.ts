import type { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { PrismaProductRepository } from './prisma-product.repository';

describe('PrismaProductRepository', () => {
  const product = { findMany: jest.fn(), findUnique: jest.fn() };
  const repository = new PrismaProductRepository({ product } as unknown as PrismaService);

  beforeEach(() => jest.clearAllMocks());

  it('list consulta ordenado por nombre con tope de 100', async () => {
    product.findMany.mockResolvedValue([{ id: '1' }]);

    await expect(repository.list()).resolves.toEqual([{ id: '1' }]);
    expect(product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: { name: 'asc' }, take: 100 }),
    );
  });

  it('findById consulta por id', async () => {
    product.findUnique.mockResolvedValue(null);

    await expect(repository.findById('abc')).resolves.toBeNull();
    expect(product.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'abc' } }));
  });
});

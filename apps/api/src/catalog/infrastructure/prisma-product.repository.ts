import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import type { ProductRepository } from '../application/ports/product.repository';
import type { Product } from '../domain/product';

const select = {
  id: true,
  name: true,
  description: true,
  priceCents: true,
  stock: true,
  imageUrl: true,
} as const;

@Injectable()
export class PrismaProductRepository implements ProductRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(): Promise<Product[]> {
    // Catálogo pequeño y acotado (seed); el tope evita respuestas sin límite.
    return this.prisma.product.findMany({ select, orderBy: { name: 'asc' }, take: 100 });
  }

  findById(id: string): Promise<Product | null> {
    return this.prisma.product.findUnique({ where: { id }, select });
  }
}

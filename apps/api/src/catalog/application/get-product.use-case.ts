import { Inject, Injectable } from '@nestjs/common';
import type { Product } from '../domain/product';
import { domainError, type DomainError } from '../../shared/domain-error';
import { err, ok, type Result } from '../../shared/result';
import { PRODUCT_REPOSITORY, type ProductRepository } from './ports/product.repository';

@Injectable()
export class GetProductUseCase {
  constructor(@Inject(PRODUCT_REPOSITORY) private readonly products: ProductRepository) {}

  async execute(id: string): Promise<Result<Product, DomainError>> {
    const product = await this.products.findById(id);
    return product ? ok(product) : err(domainError('PRODUCT_NOT_FOUND'));
  }
}

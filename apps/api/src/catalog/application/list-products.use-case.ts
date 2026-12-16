import { Inject, Injectable } from '@nestjs/common';
import type { Product } from '../domain/product';
import { ok, type Result } from '../../shared/result';
import type { DomainError } from '../../shared/domain-error';
import { PRODUCT_REPOSITORY, type ProductRepository } from './ports/product.repository';

@Injectable()
export class ListProductsUseCase {
  constructor(@Inject(PRODUCT_REPOSITORY) private readonly products: ProductRepository) {}

  async execute(): Promise<Result<Product[], DomainError>> {
    return ok(await this.products.list());
  }
}

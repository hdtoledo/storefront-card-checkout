import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { unwrapResult } from '../../common/http/unwrap-result';
import { GetProductUseCase } from '../application/get-product.use-case';
import { ListProductsUseCase } from '../application/list-products.use-case';
import type { Product } from '../domain/product';

@Controller('products')
export class ProductsController {
  constructor(
    private readonly listProducts: ListProductsUseCase,
    private readonly getProduct: GetProductUseCase,
  ) {}

  @Get()
  async list(): Promise<Product[]> {
    return unwrapResult(await this.listProducts.execute());
  }

  @Get(':id')
  async detail(@Param('id', new ParseUUIDPipe()) id: string): Promise<Product> {
    return unwrapResult(await this.getProduct.execute(id));
  }
}

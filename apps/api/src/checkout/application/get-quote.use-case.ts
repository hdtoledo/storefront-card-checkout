import { Inject, Injectable } from '@nestjs/common';
import {
  PRODUCT_REPOSITORY,
  type ProductRepository,
} from '../../catalog/application/ports/product.repository';
import type { Product } from '../../catalog/domain/product';
import { domainError, type DomainError } from '../../shared/domain-error';
import { andThen, err, ok, type Result } from '../../shared/result';
import { computeAmounts, type Amounts } from '../domain/money';
import { CHECKOUT_CONFIG, type CheckoutConfig } from './checkout.config';

export interface Quote {
  readonly product: Pick<Product, 'id' | 'name' | 'imageUrl' | 'priceCents' | 'stock'>;
  readonly quantity: number;
  readonly amounts: Amounts;
}

/**
 * Cotiza una compra antes de pagar: producto + tarifa base + envío calculados en el servidor, que
 * es la única fuente de los montos (el navegador solo los muestra).
 */
@Injectable()
export class GetQuoteUseCase {
  constructor(
    @Inject(PRODUCT_REPOSITORY) private readonly products: ProductRepository,
    @Inject(CHECKOUT_CONFIG) private readonly config: CheckoutConfig,
  ) {}

  execute(productId: string, quantity: number): Promise<Result<Quote, DomainError>> {
    return andThen(this.loadProduct(productId), (product) =>
      andThen(this.ensureStock(product, quantity), () =>
        andThen(this.amountsFor(product, quantity), (amounts) =>
          ok({
            product: {
              id: product.id,
              name: product.name,
              imageUrl: product.imageUrl,
              priceCents: product.priceCents,
              stock: product.stock,
            },
            quantity,
            amounts,
          }),
        ),
      ),
    );
  }

  private async loadProduct(productId: string): Promise<Result<Product, DomainError>> {
    const product = await this.products.findById(productId);
    return product ? ok(product) : err(domainError('PRODUCT_NOT_FOUND'));
  }

  private ensureStock(product: Product, quantity: number): Result<Product, DomainError> {
    return product.stock >= quantity ? ok(product) : err(domainError('OUT_OF_STOCK'));
  }

  private amountsFor(product: Product, quantity: number): Result<Amounts, DomainError> {
    return computeAmounts({
      unitPriceCents: product.priceCents,
      quantity,
      baseFeeCents: this.config.baseFeeCents,
      deliveryFeeCents: this.config.deliveryFeeCents,
    });
  }
}

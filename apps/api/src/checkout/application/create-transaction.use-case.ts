import { Inject, Injectable } from '@nestjs/common';
import {
  PRODUCT_REPOSITORY,
  type ProductRepository,
} from '../../catalog/application/ports/product.repository';
import type { Product } from '../../catalog/domain/product';
import { domainError, type DomainError } from '../../shared/domain-error';
import { andThen, err, ok, type Result } from '../../shared/result';
import { computeAmounts, type Amounts } from '../domain/money';
import { newReference, type TransactionDetails } from '../domain/transaction';
import { CHECKOUT_CONFIG, type CheckoutConfig } from './checkout.config';
import { TRANSACTION_REPOSITORY, type TransactionRepository } from './ports/transaction.repository';

export interface CreateTransactionCommand {
  readonly idempotencyKey: string;
  readonly productId: string;
  readonly quantity: number;
  readonly customer: { fullName: string; email: string; phone: string };
  readonly delivery: { address: string; city: string; region: string; phone: string };
}

export interface CreatedTransaction {
  readonly details: TransactionDetails;
  readonly created: boolean;
}

/** Paso 1 del checkout: valida, calcula montos en el servidor y crea la transacción PENDING. */
@Injectable()
export class CreateTransactionUseCase {
  constructor(
    @Inject(PRODUCT_REPOSITORY) private readonly products: ProductRepository,
    @Inject(TRANSACTION_REPOSITORY) private readonly transactions: TransactionRepository,
    @Inject(CHECKOUT_CONFIG) private readonly config: CheckoutConfig,
  ) {}

  /**
   * Primero se busca la clave de idempotencia: un reintento devuelve la transacción existente
   * aunque el stock se haya agotado entretanto.
   */
  execute(command: CreateTransactionCommand): Promise<Result<CreatedTransaction, DomainError>> {
    return andThen(this.findReplay(command), (replay) =>
      replay
        ? ok(replay)
        : andThen(this.loadProduct(command.productId), (product) =>
            andThen(this.ensureStock(product, command.quantity), () =>
              andThen(this.amountsFor(product, command.quantity), (amounts) =>
                this.persist(command, amounts),
              ),
            ),
          ),
    );
  }

  private async findReplay(
    command: CreateTransactionCommand,
  ): Promise<Result<CreatedTransaction | null, DomainError>> {
    const existing = await this.transactions.findByIdempotencyKey(command.idempotencyKey);
    if (!existing) return ok(null);
    return this.verifyReplay({ details: existing, created: false }, command);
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

  private async persist(
    command: CreateTransactionCommand,
    amounts: Amounts,
  ): Promise<Result<CreatedTransaction, DomainError>> {
    const result = await this.transactions.createIfAbsent({
      idempotencyKey: command.idempotencyKey,
      reference: newReference(),
      productId: command.productId,
      quantity: command.quantity,
      amounts,
      customer: command.customer,
      delivery: command.delivery,
    });
    return this.verifyReplay(result, command);
  }

  /** Misma clave con otro contenido: el cliente reutilizó la clave por error. */
  private verifyReplay(
    result: CreatedTransaction,
    command: CreateTransactionCommand,
  ): Result<CreatedTransaction, DomainError> {
    const { transaction, customer } = result.details;
    const sameRequest =
      transaction.productId === command.productId &&
      transaction.quantity === command.quantity &&
      customer.email === command.customer.email;
    return result.created || sameRequest ? ok(result) : err(domainError('IDEMPOTENCY_CONFLICT'));
  }
}

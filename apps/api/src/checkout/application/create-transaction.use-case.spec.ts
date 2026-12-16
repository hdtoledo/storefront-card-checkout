import {
  checkoutConfig,
  makeDetails,
  makeProduct,
  makeProductRepo,
  makeTransactionRepo,
} from '../../testing/checkout.fixtures';
import { CreateTransactionUseCase, type CreateTransactionCommand } from './create-transaction.use-case';

const command: CreateTransactionCommand = {
  idempotencyKey: '0f8fad5b-d9cb-469f-a165-70867728950e',
  productId: 'product-1',
  quantity: 2,
  customer: { fullName: 'Ana Pérez', email: 'ana@example.com', phone: '3001234567' },
  delivery: { address: 'Calle 1 # 2-3', city: 'Medellín', region: 'Antioquia', phone: '3001234567' },
};

describe('CreateTransactionUseCase', () => {
  const setup = () => {
    const products = makeProductRepo();
    const transactions = makeTransactionRepo();
    products.findById.mockResolvedValue(makeProduct());
    transactions.findByIdempotencyKey.mockResolvedValue(null);
    transactions.createIfAbsent.mockResolvedValue({ details: makeDetails(), created: true });
    return {
      products,
      transactions,
      useCase: new CreateTransactionUseCase(products, transactions, checkoutConfig),
    };
  };

  it('crea la transacción con los montos calculados en el servidor', async () => {
    const { transactions, useCase } = setup();
    const result = await useCase.execute(command);

    expect(result).toMatchObject({ ok: true, value: { created: true } });
    expect(transactions.createIfAbsent).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: command.idempotencyKey,
        productId: 'product-1',
        quantity: 2,
        reference: expect.stringMatching(/^ORD-[0-9a-f]{32}$/),
        amounts: {
          productAmountCents: 2_000_000,
          baseFeeCents: 300_000,
          deliveryFeeCents: 800_000,
          totalCents: 3_100_000,
        },
      }),
    );
  });

  it('producto inexistente: PRODUCT_NOT_FOUND y no persiste nada', async () => {
    const { products, transactions, useCase } = setup();
    products.findById.mockResolvedValue(null);
    expect(await useCase.execute(command)).toEqual({ ok: false, error: { code: 'PRODUCT_NOT_FOUND' } });
    expect(transactions.createIfAbsent).not.toHaveBeenCalled();
  });

  it('stock insuficiente: OUT_OF_STOCK y no persiste nada', async () => {
    const { products, transactions, useCase } = setup();
    products.findById.mockResolvedValue(makeProduct({ stock: 1 }));
    expect(await useCase.execute(command)).toEqual({ ok: false, error: { code: 'OUT_OF_STOCK' } });
    expect(transactions.createIfAbsent).not.toHaveBeenCalled();
  });

  it('cantidad inválida: INVALID_QUANTITY', async () => {
    const { transactions, useCase } = setup();
    const result = await useCase.execute({ ...command, quantity: 0 });
    expect(result).toEqual({ ok: false, error: { code: 'INVALID_QUANTITY' } });
    expect(transactions.createIfAbsent).not.toHaveBeenCalled();
  });

  it('total que desborda las columnas de 32 bits: AMOUNT_TOO_LARGE', async () => {
    const { products, transactions, useCase } = setup();
    products.findById.mockResolvedValue(makeProduct({ priceCents: 1_500_000_000, stock: 10 }));
    expect(await useCase.execute(command)).toEqual({ ok: false, error: { code: 'AMOUNT_TOO_LARGE' } });
    expect(transactions.createIfAbsent).not.toHaveBeenCalled();
  });

  describe('idempotencia', () => {
    it('un reintento con la misma clave devuelve la existente SIN consultar stock ni crear otra', async () => {
      const { products, transactions, useCase } = setup();
      transactions.findByIdempotencyKey.mockResolvedValue(makeDetails());

      const result = await useCase.execute(command);

      expect(result).toMatchObject({ ok: true, value: { created: false } });
      expect(products.findById).not.toHaveBeenCalled();
      expect(transactions.createIfAbsent).not.toHaveBeenCalled();
    });

    it('el reintento funciona aunque el stock se haya agotado entretanto', async () => {
      const { products, transactions, useCase } = setup();
      transactions.findByIdempotencyKey.mockResolvedValue(makeDetails());
      products.findById.mockResolvedValue(makeProduct({ stock: 0 }));

      expect(await useCase.execute(command)).toMatchObject({ ok: true, value: { created: false } });
    });

    it('carrera: otra solicitud creó la misma clave a la vez, se devuelve la ganadora', async () => {
      const { transactions, useCase } = setup();
      transactions.createIfAbsent.mockResolvedValue({ details: makeDetails(), created: false });
      expect(await useCase.execute(command)).toMatchObject({ ok: true, value: { created: false } });
    });

    it.each([
      ['otro producto', { transaction: { productId: 'otro' } }],
      ['otra cantidad', { transaction: { quantity: 3 } }],
    ])('la misma clave con %s es IDEMPOTENCY_CONFLICT', async (_caso, overrides) => {
      const { transactions, useCase } = setup();
      transactions.findByIdempotencyKey.mockResolvedValue(makeDetails(overrides));
      expect(await useCase.execute(command)).toEqual({
        ok: false,
        error: { code: 'IDEMPOTENCY_CONFLICT' },
      });
    });

    it('la misma clave con otro cliente es IDEMPOTENCY_CONFLICT', async () => {
      const { transactions, useCase } = setup();
      const other = makeDetails();
      transactions.findByIdempotencyKey.mockResolvedValue({
        ...other,
        customer: { ...other.customer, email: 'otra@example.com' },
      });
      expect(await useCase.execute(command)).toEqual({
        ok: false,
        error: { code: 'IDEMPOTENCY_CONFLICT' },
      });
    });
  });
});

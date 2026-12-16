import {
  createTransactionSchema,
  idempotencyKeySchema,
  payTransactionSchema,
} from './transaction.dto';

const validCreate = {
  productId: '5b1f5c0e-6d0a-4b57-9d0b-1f7d7f0a1a11',
  quantity: 2,
  customer: { fullName: 'Ana Pérez', email: 'ana@example.com', phone: '+573001112233' },
  delivery: { address: 'Calle 1 # 2-3', city: 'Bogotá', region: 'Cundinamarca', phone: '3001112233' },
};

describe('createTransactionSchema', () => {
  it('acepta un payload válido', () => {
    expect(createTransactionSchema.safeParse(validCreate).success).toBe(true);
  });

  it('normaliza el email (trim + minúsculas)', () => {
    const result = createTransactionSchema.parse({
      ...validCreate,
      customer: { ...validCreate.customer, email: '  Ana@Example.COM ' },
    });

    expect(result.customer.email).toBe('ana@example.com');
  });

  it('rechaza campos extra', () => {
    expect(createTransactionSchema.safeParse({ ...validCreate, extra: 1 }).success).toBe(false);
    expect(
      createTransactionSchema.safeParse({
        ...validCreate,
        customer: { ...validCreate.customer, role: 'admin' },
      }).success,
    ).toBe(false);
  });

  it.each([0, 11])('rechaza quantity %d', (quantity) => {
    expect(createTransactionSchema.safeParse({ ...validCreate, quantity }).success).toBe(false);
  });

  it('rechaza teléfono inválido', () => {
    expect(
      createTransactionSchema.safeParse({
        ...validCreate,
        customer: { ...validCreate.customer, phone: 'abc' },
      }).success,
    ).toBe(false);
  });

  it('rechaza productId que no es uuid', () => {
    expect(createTransactionSchema.safeParse({ ...validCreate, productId: '123' }).success).toBe(false);
  });
});

describe('payTransactionSchema', () => {
  it('acepta el token y aplica installments=1 por defecto', () => {
    expect(payTransactionSchema.parse({ cardToken: 'tok_stagtest_abc123' })).toEqual({
      cardToken: 'tok_stagtest_abc123',
      installments: 1,
    });
  });

  it('respeta installments explícito', () => {
    expect(payTransactionSchema.parse({ cardToken: 'tok_stagtest_abc123', installments: 12 }).installments).toBe(
      12,
    );
  });

  it('rechaza token sin prefijo tok_', () => {
    expect(payTransactionSchema.safeParse({ cardToken: 'abc_stagtest_abc123' }).success).toBe(false);
  });

  it.each([0, 37])('rechaza installments %d', (installments) => {
    expect(payTransactionSchema.safeParse({ cardToken: 'tok_stagtest_abc123', installments }).success).toBe(
      false,
    );
  });
});

describe('idempotencyKeySchema', () => {
  it('acepta uuid v4', () => {
    expect(idempotencyKeySchema.safeParse('9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d').success).toBe(true);
  });

  it('rechaza texto', () => {
    expect(idempotencyKeySchema.safeParse('no-es-uuid').success).toBe(false);
  });
});

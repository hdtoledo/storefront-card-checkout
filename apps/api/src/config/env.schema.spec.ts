import { validateEnv } from './env.schema';

const valid = {
  CORS_ORIGIN: 'http://localhost:5173, https://shop.example.com',
  DATABASE_URL: 'postgresql://u:p@127.0.0.1:5432/db',
  PAYMENT_API_URL: 'https://sandbox.example.com/v1',
  PAYMENT_PUBLIC_KEY: 'pub',
  PAYMENT_PRIVATE_KEY: 'prv',
  PAYMENT_EVENTS_SECRET: 'events',
  PAYMENT_INTEGRITY_SECRET: 'integrity',
  BASE_FEE_COP: '3000',
  DELIVERY_FEE_COP: '8000',
};

describe('validateEnv', () => {
  it('aplica valores por defecto y convierte tipos', () => {
    const env = validateEnv(valid);
    expect(env.PORT).toBe(3001);
    expect(env.HOST).toBe('127.0.0.1');
    expect(env.NODE_ENV).toBe('development');
    expect(env.BASE_FEE_COP).toBe(3000);
    expect(env.CORS_ORIGIN).toEqual(['http://localhost:5173', 'https://shop.example.com']);
  });

  it('falla si falta un secreto y nombra la variable sin exponer valores', () => {
    const { PAYMENT_EVENTS_SECRET: _omitted, ...incomplete } = valid;
    expect(() => validateEnv(incomplete)).toThrow(/PAYMENT_EVENTS_SECRET/);
  });

  it('rechaza secretos vacíos', () => {
    expect(() => validateEnv({ ...valid, PAYMENT_INTEGRITY_SECRET: '' })).toThrow(
      /PAYMENT_INTEGRITY_SECRET/,
    );
  });

  it('no incluye valores sensibles en el mensaje de error', () => {
    let message = '';
    try {
      validateEnv({ ...valid, PAYMENT_PRIVATE_KEY: 'super-secret-value', PORT: 'abc' });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/PORT/);
    expect(message).not.toContain('super-secret-value');
  });

  it('rechaza orígenes CORS que no sean URL', () => {
    expect(() => validateEnv({ ...valid, CORS_ORIGIN: '*' })).toThrow(/CORS_ORIGIN/);
  });

  it('normaliza los orígenes CORS (sin barra final ni ruta)', () => {
    const env = validateEnv({
      ...valid,
      CORS_ORIGIN: 'http://localhost:5173/, https://shop.example.com/app',
    });
    expect(env.CORS_ORIGIN).toEqual(['http://localhost:5173', 'https://shop.example.com']);
  });

  it('exige que DATABASE_URL sea de PostgreSQL', () => {
    expect(() => validateEnv({ ...valid, DATABASE_URL: 'mysql://host/db' })).toThrow(/DATABASE_URL/);
    expect(() => validateEnv({ ...valid, DATABASE_URL: 'postgres://host/db' })).not.toThrow();
  });

  describe('producción', () => {
    const prod = { ...valid, NODE_ENV: 'production', CORS_ORIGIN: 'https://shop.example.com' };

    it('acepta HTTPS en la pasarela y en CORS', () => {
      expect(() => validateEnv(prod)).not.toThrow();
    });

    it('rechaza una pasarela por http', () => {
      expect(() =>
        validateEnv({ ...prod, PAYMENT_API_URL: 'http://sandbox.example.com/v1' }),
      ).toThrow(/PAYMENT_API_URL/);
    });

    it('rechaza orígenes CORS por http', () => {
      expect(() => validateEnv({ ...prod, CORS_ORIGIN: 'http://shop.example.com' })).toThrow(
        /CORS_ORIGIN/,
      );
    });

    it('en desarrollo permite http', () => {
      expect(() =>
        validateEnv({ ...valid, PAYMENT_API_URL: 'http://localhost:4000/v1' }),
      ).not.toThrow();
    });
  });

  it('rechaza montos negativos o decimales', () => {
    expect(() => validateEnv({ ...valid, BASE_FEE_COP: '-1' })).toThrow(/BASE_FEE_COP/);
    expect(() => validateEnv({ ...valid, DELIVERY_FEE_COP: '10.5' })).toThrow(/DELIVERY_FEE_COP/);
  });
});

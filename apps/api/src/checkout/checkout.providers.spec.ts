import { buildCheckoutConfig, buildGatewayConfig } from './checkout.providers';

describe('buildCheckoutConfig', () => {
  it('convierte pesos a centavos y fija el sondeo', () => {
    expect(buildCheckoutConfig({ BASE_FEE_COP: 3000, DELIVERY_FEE_COP: 5000 })).toEqual({
      baseFeeCents: 300_000,
      deliveryFeeCents: 500_000,
      pollAttempts: 8,
      pollIntervalMs: 1500,
      pollDeadlineMs: 20_000,
      claimStaleMs: 45_000,
      expiryMs: 900_000,
      sweepAgeMs: 120_000,
      sweepIntervalMs: 60_000,
    });
  });
});

describe('buildGatewayConfig', () => {
  const base = {
    PAYMENT_PUBLIC_KEY: 'pub_test_x',
    PAYMENT_PRIVATE_KEY: 'prv_test_x',
    PAYMENT_INTEGRITY_SECRET: 'integ_test_x',
  };

  it('quita barras finales de la URL y copia las llaves', () => {
    expect(buildGatewayConfig({ ...base, PAYMENT_API_URL: 'https://api.example.com/v1///' })).toEqual({
      apiUrl: 'https://api.example.com/v1',
      publicKey: 'pub_test_x',
      privateKey: 'prv_test_x',
      integritySecret: 'integ_test_x',
      timeoutMs: 8000,
    });
  });

  it('deja intacta una URL sin barra final', () => {
    expect(buildGatewayConfig({ ...base, PAYMENT_API_URL: 'https://api.example.com/v1' }).apiUrl).toBe(
      'https://api.example.com/v1',
    );
  });
});

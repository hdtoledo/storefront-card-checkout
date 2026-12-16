import { HttpException } from '@nestjs/common';
import type { DomainErrorCode } from '../../shared/domain-error';
import { err, ok } from '../../shared/result';
import { unwrapResult } from './unwrap-result';

describe('unwrapResult', () => {
  it('devuelve el valor de un ok', () => {
    expect(unwrapResult(ok({ a: 1 }))).toEqual({ a: 1 });
  });

  const cases: ReadonlyArray<readonly [DomainErrorCode, number]> = [
    ['PRODUCT_NOT_FOUND', 404],
    ['TRANSACTION_NOT_FOUND', 404],
    ['INVALID_QUANTITY', 422],
    ['AMOUNT_TOO_LARGE', 422],
    ['OUT_OF_STOCK', 409],
    ['IDEMPOTENCY_CONFLICT', 409],
    ['PAYMENT_DATA_REJECTED', 422],
    ['PAYMENT_PROVIDER_UNAVAILABLE', 502],
  ];

  it.each(cases)('traduce %s a HTTP %d con payload {code}', (code, status) => {
    let caught: unknown;
    try {
      unwrapResult(err({ code }));
    } catch (e) {
      caught = e;
    }

    expect(caught).toBeInstanceOf(HttpException);
    expect((caught as HttpException).getStatus()).toBe(status);
    expect((caught as HttpException).getResponse()).toEqual({ code });
  });
});

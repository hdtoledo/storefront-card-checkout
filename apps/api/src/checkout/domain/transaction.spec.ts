import { domainError } from '../../shared/domain-error';
import { fromGatewayStatus, newReference, planOutcome, type GatewayStatus } from './transaction';

describe('planOutcome', () => {
  it('aprobado: la entrega queda lista para enviar y el stock se conserva', () => {
    expect(planOutcome('APPROVED')).toEqual({ deliveryStatus: 'READY_TO_SHIP', releaseStock: false });
  });

  it.each(['DECLINED', 'ERROR'] as const)('%s: se cancela la entrega y se repone el stock', (status) => {
    expect(planOutcome(status)).toEqual({ deliveryStatus: 'CANCELLED', releaseStock: true });
  });
});

describe('fromGatewayStatus', () => {
  it.each<[GatewayStatus, string]>([
    ['APPROVED', 'APPROVED'],
    ['DECLINED', 'DECLINED'],
    ['PENDING', 'PENDING'],
    ['VOIDED', 'ERROR'],
    ['ERROR', 'ERROR'],
  ])('%s -> %s', (gateway, expected) => {
    expect(fromGatewayStatus(gateway)).toBe(expected);
  });
});

describe('newReference', () => {
  it('genera referencias únicas con prefijo y sin guiones', () => {
    const first = newReference();
    expect(first).toMatch(/^ORD-[0-9a-f]{32}$/);
    expect(newReference()).not.toBe(first);
  });
});

describe('domainError', () => {
  it('crea un error con su código', () => {
    expect(domainError('OUT_OF_STOCK')).toEqual({ code: 'OUT_OF_STOCK' });
  });
});

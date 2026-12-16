import {
  ArgumentsHost,
  BadRequestException,
  ConflictException,
  HttpException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AllExceptionsFilter, ErrorBody } from './all-exceptions.filter';

function createHost(url = '/api/v1/items/1?email=a@b.co') {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({ method: 'GET', originalUrl: url }),
      getResponse: () => ({ status }),
    }),
  } as unknown as ArgumentsHost;
  return { host, status, json };
}

describe('AllExceptionsFilter', () => {
  const filter = new AllExceptionsFilter();
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('responde 404 con formato estándar y sin query string en path', () => {
    const { host, status, json } = createHost();
    filter.catch(new NotFoundException('detalle interno'), host);

    expect(status).toHaveBeenCalledWith(404);
    const body = json.mock.calls[0][0] as ErrorBody;
    expect(body).toMatchObject({
      success: false,
      statusCode: 404,
      error: 'Not Found',
      code: 'RESOURCE_NOT_FOUND',
      path: '/api/v1/items/1',
    });
    expect(body.message).not.toContain('detalle interno');
    expect(typeof body.timestamp).toBe('string');
  });

  it('propaga code y fieldErrors de una validación 400', () => {
    const { host, json } = createHost();
    filter.catch(
      new BadRequestException({ code: 'VALIDATION_ERROR', fieldErrors: { qty: ['mínimo 1'] } }),
      host,
    );
    const body = json.mock.calls[0][0] as ErrorBody;
    expect(body.code).toBe('VALIDATION_ERROR');
    expect(body.fieldErrors).toEqual({ qty: ['mínimo 1'] });
  });

  it('acepta un code propio en 409', () => {
    const { host, json } = createHost();
    filter.catch(new ConflictException({ code: 'OUT_OF_STOCK' }), host);
    expect((json.mock.calls[0][0] as ErrorBody).code).toBe('OUT_OF_STOCK');
  });

  it('mapea un 4xx no tabulado al formato 400 genérico con su status', () => {
    const { host, status, json } = createHost();
    filter.catch(new HttpException('teapot', 418), host);
    expect(status).toHaveBeenCalledWith(418);
    expect((json.mock.calls[0][0] as ErrorBody).code).toBe('BAD_REQUEST');
  });

  it('enmascara errores no controlados como 500 y registra el stack', () => {
    const { host, status, json } = createHost();
    filter.catch(new Error('password authentication failed for user "app"'), host);

    expect(status).toHaveBeenCalledWith(500);
    const body = json.mock.calls[0][0] as ErrorBody;
    expect(body.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(body)).not.toContain('password');
    expect(errorSpy).toHaveBeenCalled();
  });

  it('ignora el code y fieldErrors personalizados en 5xx', () => {
    const { host, json } = createHost();
    filter.catch(
      new HttpException({ code: 'LEAK', fieldErrors: { x: ['y'] } }, 503),
      host,
    );
    const body = json.mock.calls[0][0] as ErrorBody;
    expect(body.code).toBe('INTERNAL_ERROR');
    expect(body.fieldErrors).toBeUndefined();
  });

  it('maneja excepciones que no son Error (valor arbitrario)', () => {
    const { host, status } = createHost();
    filter.catch('boom', host);
    expect(status).toHaveBeenCalledWith(500);
  });
});

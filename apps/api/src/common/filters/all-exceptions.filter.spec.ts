import {
  ArgumentsHost,
  BadGatewayException,
  BadRequestException,
  ConflictException,
  HttpException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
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

  const run = (exception: unknown) => {
    const ctx = createHost();
    filter.catch(exception, ctx.host);
    return { ...ctx, body: ctx.json.mock.calls[0][0] as ErrorBody };
  };

  it('responde 404 con formato estándar y sin query string en path', () => {
    const { status, body } = run(new NotFoundException('detalle interno'));

    expect(status).toHaveBeenCalledWith(404);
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
    const { body } = run(
      new BadRequestException({ code: 'VALIDATION_ERROR', fieldErrors: { qty: ['mínimo 1'] } }),
    );
    expect(body.code).toBe('VALIDATION_ERROR');
    expect(body.fieldErrors).toEqual({ qty: ['mínimo 1'] });
  });

  it('acepta un code propio en 409', () => {
    const { body } = run(new ConflictException({ code: 'OUT_OF_STOCK' }));
    expect(body.code).toBe('OUT_OF_STOCK');
  });

  it('descarta un code con forma inválida y usa el de la tabla', () => {
    const { body } = run(new ConflictException({ code: 'contraseña incorrecta para a@b.co' }));
    expect(body.code).toBe('CONFLICT');
  });

  it.each([
    ['no es objeto', 'texto'],
    ['es un arreglo', ['x']],
    ['tiene valores que no son arreglos de texto', { qty: 'mínimo 1' }],
    ['tiene mensajes que no son texto', { qty: [1] }],
    ['está vacío', {}],
  ])('descarta fieldErrors cuando %s', (_caso, fieldErrors) => {
    const { body } = run(new BadRequestException({ code: 'VALIDATION_ERROR', fieldErrors }));
    expect(body.fieldErrors).toBeUndefined();
  });

  it('descarta fieldErrors con más de 20 claves', () => {
    const fieldErrors = Object.fromEntries(
      Array.from({ length: 21 }, (_, index) => [`campo${index}`, ['inválido']]),
    );
    const { body } = run(new BadRequestException({ code: 'VALIDATION_ERROR', fieldErrors }));
    expect(body.fieldErrors).toBeUndefined();
  });

  it('mapea un 4xx no tabulado a un error genérico coherente con su status', () => {
    const { status, body } = run(new HttpException('teapot', 418));
    expect(status).toHaveBeenCalledWith(418);
    expect(body.error).toBe('Client Error');
    expect(body.code).toBe('BAD_REQUEST');
  });

  it('tabula 405 y 429', () => {
    expect(run(new HttpException('x', 405)).body.code).toBe('METHOD_NOT_ALLOWED');
    expect(run(new HttpException('x', 429)).body.code).toBe('RATE_LIMITED');
  });

  describe('errores 4xx de body-parser (http-errors)', () => {
    it('413 expuesto responde 413 sin loguear como error', () => {
      const { status, body } = run(
        Object.assign(new Error('request entity too large'), { status: 413, expose: true }),
      );
      expect(status).toHaveBeenCalledWith(413);
      expect(body.code).toBe('PAYLOAD_TOO_LARGE');
      expect(body.message).not.toContain('entity');
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('415 expuesto responde 415', () => {
      const { status, body } = run(
        Object.assign(new Error('unsupported charset'), { status: 415, expose: true }),
      );
      expect(status).toHaveBeenCalledWith(415);
      expect(body.code).toBe('UNSUPPORTED_MEDIA_TYPE');
    });

    it('un 4xx sin expose se trata como 500', () => {
      const { status } = run(Object.assign(new Error('x'), { status: 413, expose: false }));
      expect(status).toHaveBeenCalledWith(500);
    });

    it('un status fuera de 4xx en un error ajeno se trata como 500', () => {
      const { status } = run(Object.assign(new Error('x'), { status: 302, expose: true }));
      expect(status).toHaveBeenCalledWith(500);
    });
  });

  describe('5xx', () => {
    it('enmascara errores no controlados como 500 y registra el stack', () => {
      const { status, body } = run(new Error('password authentication failed for user "app"'));

      expect(status).toHaveBeenCalledWith(500);
      expect(body.code).toBe('INTERNAL_ERROR');
      expect(JSON.stringify(body)).not.toContain('password');
      expect(errorSpy).toHaveBeenCalled();
    });

    it('ignora code y fieldErrors personalizados', () => {
      const { body } = run(
        new HttpException({ code: 'LEAK', fieldErrors: { x: ['y'] } }, 500),
      );
      expect(body.code).toBe('INTERNAL_ERROR');
      expect(body.fieldErrors).toBeUndefined();
    });

    it('mantiene la semántica de 502 y 503 hacia el cliente', () => {
      expect(run(new BadGatewayException('pasarela caída')).body.code).toBe('UPSTREAM_ERROR');
      const unavailable = run(new ServiceUnavailableException());
      expect(unavailable.body.code).toBe('SERVICE_UNAVAILABLE');
      expect(unavailable.body.message).not.toContain('pasarela');
    });

    it('tabula 504', () => {
      expect(run(new HttpException('x', 504)).body.code).toBe('UPSTREAM_TIMEOUT');
    });

    it('un 5xx no tabulado cae al 500 genérico', () => {
      const { status, body } = run(new HttpException('x', 507));
      expect(status).toHaveBeenCalledWith(507);
      expect(body.code).toBe('INTERNAL_ERROR');
    });

    it('maneja excepciones que no son Error (valor arbitrario)', () => {
      const { status } = run('boom');
      expect(status).toHaveBeenCalledWith(500);
    });

    it('trata null como error desconocido', () => {
      const { status } = run(null);
      expect(status).toHaveBeenCalledWith(500);
    });
  });
});

import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from './zod-validation.pipe';

const schema = z.object({ qty: z.coerce.number().int().min(1), email: z.email() });

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe(schema);

  it('devuelve el valor parseado con coerciones', () => {
    expect(pipe.transform({ qty: '2', email: 'a@b.co' })).toEqual({ qty: 2, email: 'a@b.co' });
  });

  it('lanza 400 con code y fieldErrors por campo', () => {
    try {
      pipe.transform({ qty: 0, email: 'no-es-email' });
      fail('debió lanzar');
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      const body = (error as BadRequestException).getResponse() as {
        code: string;
        fieldErrors: Record<string, string[]>;
      };
      expect(body.code).toBe('VALIDATION_ERROR');
      expect(Object.keys(body.fieldErrors).sort()).toEqual(['email', 'qty']);
    }
  });

  it('usa la clave "_" cuando el error es de la raíz', () => {
    try {
      pipe.transform('no-objeto');
      fail('debió lanzar');
    } catch (error) {
      const body = (error as BadRequestException).getResponse() as {
        fieldErrors: Record<string, string[]>;
      };
      expect(body.fieldErrors._).toBeDefined();
    }
  });
});

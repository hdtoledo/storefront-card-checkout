import { andThen, err, map, mapErr, ok, Result } from './result';

describe('Result (ROP)', () => {
  it('ok y err construyen los casos', () => {
    expect(ok(1)).toEqual({ ok: true, value: 1 });
    expect(err('x')).toEqual({ ok: false, error: 'x' });
  });

  describe('andThen', () => {
    it('encadena pasos síncronos y asíncronos', async () => {
      const result = await andThen(ok(2), (n) => andThen(ok(n * 3), async (m) => ok(m + 1)));
      expect(result).toEqual(ok(7));
    });

    it('acepta una promesa como entrada', async () => {
      expect(await andThen(Promise.resolve(ok(1)), (n) => ok(n + 1))).toEqual(ok(2));
    });

    it('corta en el primer error y no ejecuta los pasos siguientes', async () => {
      const next = jest.fn();
      const result = await andThen(err('falló') as Result<number, string>, next);
      expect(result).toEqual(err('falló'));
      expect(next).not.toHaveBeenCalled();
    });

    it('propaga el error del paso', async () => {
      const result = await andThen(ok(1), () => err('paso'));
      expect(result).toEqual(err('paso'));
    });
  });

  describe('map', () => {
    it('transforma el valor exitoso', async () => {
      expect(await map(ok(2), (n) => n * 2)).toEqual(ok(4));
    });

    it('deja pasar el error', async () => {
      const transform = jest.fn();
      expect(await map(err('e') as Result<number, string>, transform)).toEqual(err('e'));
      expect(transform).not.toHaveBeenCalled();
    });
  });

  describe('mapErr', () => {
    it('transforma el error', async () => {
      expect(await mapErr(err('e') as Result<number, string>, (e) => e.toUpperCase())).toEqual(
        err('E'),
      );
    });

    it('deja pasar el valor exitoso', async () => {
      expect(await mapErr(ok(1) as Result<number, string>, (e) => e.length)).toEqual(ok(1));
    });
  });
});

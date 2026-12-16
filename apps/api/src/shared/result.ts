/**
 * Railway Oriented Programming: cada paso devuelve un Result; el primer error
 * corta la cadena ("sale de la vía") y los pasos siguientes no se ejecutan.
 */
export interface Ok<T> {
  readonly ok: true;
  readonly value: T;
}

export interface Err<E> {
  readonly ok: false;
  readonly error: E;
}

export type Result<T, E> = Ok<T> | Err<E>;
export type MaybeAsync<T> = T | Promise<T>;

export const ok = <T>(value: T): Ok<T> => ({ ok: true, value });
export const err = <E>(error: E): Err<E> => ({ ok: false, error });

/** Encadena un paso que puede fallar (flatMap). Acepta pasos síncronos o asíncronos. */
export async function andThen<T, U, E, F>(
  result: MaybeAsync<Result<T, E>>,
  step: (value: T) => MaybeAsync<Result<U, F>>,
): Promise<Result<U, E | F>> {
  const current = await result;
  return current.ok ? step(current.value) : current;
}

/** Transforma el valor exitoso sin posibilidad de fallo. */
export async function map<T, U, E>(
  result: MaybeAsync<Result<T, E>>,
  transform: (value: T) => U,
): Promise<Result<U, E>> {
  const current = await result;
  return current.ok ? ok(transform(current.value)) : current;
}

/** Transforma el error (p. ej. de un error de infraestructura a uno de dominio). */
export async function mapErr<T, E, F>(
  result: MaybeAsync<Result<T, E>>,
  transform: (error: E) => F,
): Promise<Result<T, F>> {
  const current = await result;
  return current.ok ? current : err(transform(current.error));
}

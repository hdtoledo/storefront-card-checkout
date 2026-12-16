/** Espera inyectable: permite probar el sondeo sin temporizadores reales. */
export interface Sleeper {
  sleep(ms: number): Promise<void>;
}

export const SLEEPER = Symbol('SLEEPER');

export {} // módulo propio: evita que sus declaraciones choquen con las de env.spec.ts

type EnvModule = typeof import('./env')

const originalConfig = window.__APP_CONFIG__

/** Importa `env` en un registro de módulos limpio (el host de jsdom por defecto es localhost). */
function loadEnv(config: unknown): EnvModule {
  window.__APP_CONFIG__ = config
  let loaded: EnvModule | undefined
  jest.isolateModules(() => {
    loaded = jest.requireActual<EnvModule>('./env')
  })
  return loaded as EnvModule
}

afterEach(() => {
  window.__APP_CONFIG__ = originalConfig
})

describe('env (host local)', () => {
  it('acepta http y combina la configuración con los valores por defecto', () => {
    const mod = loadEnv({ paymentPublicKey: 'pub_test_abc123' })
    expect(mod.isLocal).toBe(true)
    expect(mod.configError).toBeNull()
    expect(mod.env.apiUrl).toBe('http://localhost:3001/api/v1')
    expect(mod.env.paymentPublicKey).toBe('pub_test_abc123')
  })

  it('sin configuración usa los defaults, pero la llave vacía es un error', () => {
    const mod = loadEnv(undefined)
    expect(mod.env.apiUrl).toBe('http://localhost:3001/api/v1')
    expect(mod.env.paymentPublicKey).toBe('')
    expect(mod.configError).not.toBeNull()
  })

  it('ignora una configuración que no es un objeto', () => {
    const mod = loadEnv('texto')
    expect(mod.env.paymentPublicKey).toBe('')
    expect(mod.configError).not.toBeNull()
  })

  it('una llave privada es un error también en local', () => {
    expect(loadEnv({ paymentPublicKey: 'prv_test_abc123' }).configError).not.toBeNull()
  })
})

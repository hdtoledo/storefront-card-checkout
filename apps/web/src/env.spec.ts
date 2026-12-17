/**
 * @jest-environment-options {"url": "https://tienda.example.com/"}
 */
// jsdom no permite redefinir `window.location`: el host no local se fija por entorno de este archivo.
export {} // módulo propio: evita que sus declaraciones choquen con las de env.local.spec.ts

type EnvModule = typeof import('./env')

const VALID = {
  apiUrl: 'https://api.tienda.example.com/api/v1',
  paymentApiUrl: 'https://pasarela.example.com/v1',
  paymentPublicKey: 'pub_test_abc123',
}

const originalConfig = window.__APP_CONFIG__

/** Importa `env` en un registro de módulos limpio con la configuración indicada. */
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

describe('env (host no local)', () => {
  it('con configuración válida no hay error', () => {
    const mod = loadEnv(VALID)
    expect(mod.isLocal).toBe(false)
    expect(mod.configError).toBeNull()
    expect(mod.env).toEqual(VALID)
  })

  it('rechaza una llave privada', () => {
    expect(loadEnv({ ...VALID, paymentPublicKey: 'prv_test_abc123' }).configError).not.toBeNull()
  })

  it('rechaza una URL http', () => {
    expect(loadEnv({ ...VALID, apiUrl: 'http://api.tienda.example.com' }).configError).not.toBeNull()
  })

  it('sin configuración es un error (falla cerrada) y no usa los valores locales como válidos', () => {
    const mod = loadEnv(undefined)
    expect(mod.configError).not.toBeNull()
  })
})

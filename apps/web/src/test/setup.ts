import '@testing-library/jest-dom'

// jsdom no implementa matchMedia ni scrollIntoView.
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }),
})
window.HTMLElement.prototype.scrollIntoView = () => undefined

// Configuración de ejecución válida para todas las pruebas (se lee al importar `env`).
window.__APP_CONFIG__ = {
  apiUrl: 'http://localhost:3001/api/v1',
  paymentApiUrl: 'https://sandbox.payment-provider.example/v1',
  paymentPublicKey: 'pub_test_abc123',
}

afterEach(() => {
  window.localStorage.clear()
})

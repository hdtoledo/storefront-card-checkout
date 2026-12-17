// Copia este archivo como `config.js` (ignorado por Git) y ajusta los valores.
// En el despliegue lo genera el pipeline. Solo valores PÚBLICOS: nunca la llave privada.
window.__APP_CONFIG__ = {
  apiUrl: 'http://localhost:3001/api/v1',
  // URL base de la API de la pasarela (sandbox), la misma PAYMENT_API_URL del backend.
  paymentApiUrl: 'https://sandbox.payment-provider.example/v1',
  paymentPublicKey: 'pub_stagtest_REEMPLAZAR',
}

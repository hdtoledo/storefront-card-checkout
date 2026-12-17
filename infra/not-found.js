// CloudFront Function (viewer-request) del front estático.
// El bucket es privado: una ruta inexistente devolvería un 403 con XML crudo de S3. Esta función
// deja pasar solo las rutas conocidas del front y responde al resto con un 404 real y una página
// de la marca. Solo se asocia al comportamiento por defecto: /api/* y /config.js no pasan por aquí.
var ALLOWED_EXACT = ['/', '/index.html', '/config.js', '/favicon.svg'];
var ALLOWED_PREFIXES = ['/assets/', '/products/'];

var PAGE =
  '<!doctype html><html lang="es"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>Página no encontrada | Nodo</title>' +
  '<style>' +
  'body{margin:0;min-height:100vh;display:grid;place-items:center;padding:16px;box-sizing:border-box;background:#f6f4ef;color:#14181f;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}' +
  'main{max-width:26rem;background:#fffdf8;border:1px solid #e3ddcf;border-radius:24px;padding:32px;text-align:center}' +
  '.c{font-size:4rem;font-weight:800;letter-spacing:-.04em;line-height:1;color:#0b6e4f}' +
  'h1{font-size:1.5rem;margin:.75rem 0 .5rem}p{color:#4a5260;line-height:1.5;margin:0 0 1.5rem}' +
  'a{display:inline-flex;align-items:center;min-height:48px;padding:0 24px;border-radius:12px;background:#0b6e4f;color:#fff;font-weight:600;text-decoration:none}' +
  'a:focus-visible{outline:3px solid #0b6e4f;outline-offset:2px}' +
  '</style></head><body><main>' +
  '<p class="c" aria-hidden="true" style="margin:0">404</p>' +
  '<h1>Página no encontrada</h1>' +
  '<p>La dirección que buscas no existe o ya no está disponible.</p>' +
  '<a href="/">Volver a la tienda</a>' +
  '</main></body></html>';

function handler(event) {
  var uri = event.request.uri;

  var allowed = ALLOWED_EXACT.indexOf(uri) !== -1;
  for (var i = 0; !allowed && i < ALLOWED_PREFIXES.length; i++) {
    allowed = uri.indexOf(ALLOWED_PREFIXES[i]) === 0;
  }
  if (allowed) return event.request;

  return {
    statusCode: 404,
    statusDescription: 'Not Found',
    headers: {
      'content-type': { value: 'text/html; charset=utf-8' },
      'cache-control': { value: 'no-store' },
      'x-content-type-options': { value: 'nosniff' },
    },
    body: PAGE,
  };
}

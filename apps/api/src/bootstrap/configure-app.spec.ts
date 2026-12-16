import type { NestExpressApplication } from '@nestjs/platform-express';
import { API_PREFIX, configureApp } from './configure-app';

function createApp() {
  return {
    disable: jest.fn(),
    set: jest.fn(),
    use: jest.fn(),
    setGlobalPrefix: jest.fn(),
    enableCors: jest.fn(),
    enableShutdownHooks: jest.fn(),
  };
}

const asApp = (app: ReturnType<typeof createApp>) => app as unknown as NestExpressApplication;

describe('configureApp', () => {
  it('aplica headers de seguridad, prefijo, CORS restringido y shutdown hooks', () => {
    const app = createApp();
    const origins = ['http://localhost:5173'];
    configureApp(asApp(app), { CORS_ORIGIN: origins, TRUST_PROXY_HOPS: 0 });

    expect(app.disable).toHaveBeenCalledWith('x-powered-by');
    expect(app.use).toHaveBeenCalledTimes(1);
    expect(app.setGlobalPrefix).toHaveBeenCalledWith(API_PREFIX);
    expect(app.enableCors).toHaveBeenCalledWith(
      expect.objectContaining({ origin: origins, credentials: false }),
    );
    expect(app.enableShutdownHooks).toHaveBeenCalled();
  });

  it('no activa trust proxy por defecto', () => {
    const app = createApp();
    configureApp(asApp(app), { CORS_ORIGIN: ['http://localhost:5173'], TRUST_PROXY_HOPS: 0 });
    expect(app.set).not.toHaveBeenCalled();
  });

  it('activa trust proxy con el número de saltos configurado', () => {
    const app = createApp();
    configureApp(asApp(app), { CORS_ORIGIN: ['https://shop.example.com'], TRUST_PROXY_HOPS: 2 });
    expect(app.set).toHaveBeenCalledWith('trust proxy', 2);
  });
});

import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import type { Env } from '../config/env.schema';

export const API_PREFIX = 'api/v1';

type AppSettings = Pick<Env, 'CORS_ORIGIN' | 'TRUST_PROXY_HOPS'>;

/** Endurecimiento HTTP común a producción y a las pruebas e2e. */
export function configureApp(app: NestExpressApplication, settings: AppSettings): void {
  app.disable('x-powered-by');
  if (settings.TRUST_PROXY_HOPS > 0) {
    // Detrás de CloudFront/ALB: sin esto el rate limit vería la IP del proxy.
    app.set('trust proxy', settings.TRUST_PROXY_HOPS);
  }
  app.use(helmet());
  app.setGlobalPrefix(API_PREFIX);
  app.enableCors({
    origin: settings.CORS_ORIGIN,
    methods: ['GET', 'POST', 'OPTIONS'],
    credentials: false,
  });
  app.enableShutdownHooks();
}

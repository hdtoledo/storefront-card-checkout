import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap/configure-app';
import type { Env } from './config/env.schema';

async function bootstrap(): Promise<void> {
  // abortOnError:false => un env inválido o fallo de DI llega al .catch (exit 1 con log), no a SIGABRT.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { abortOnError: false });
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  configureApp(app, {
    CORS_ORIGIN: config.get('CORS_ORIGIN', { infer: true }),
    TRUST_PROXY_HOPS: config.get('TRUST_PROXY_HOPS', { infer: true }),
  });

  await app.listen(config.get('PORT', { infer: true }), config.get('HOST', { infer: true }));
}

bootstrap().catch((error: unknown) => {
  // validateEnv solo incluye nombres de variables en el mensaje, nunca valores.
  new Logger('Bootstrap').error(
    'No se pudo iniciar la aplicación',
    error instanceof Error ? (error.stack ?? error.message) : String(error),
  );
  process.exit(1);
});

import { resolve } from 'node:path';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { CatalogModule } from './catalog/catalog.module';
import { CheckoutModule } from './checkout/checkout.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { HealthController } from './common/http/health.controller';
import { PrismaModule } from './infrastructure/prisma/prisma.module';
import { validateEnv } from './config/env.schema';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      // .env de la raíz del monorepo (compartido con docker compose) y, como respaldo, el de apps/api.
      envFilePath: [resolve(__dirname, '../../../.env'), '.env'],
    }),
    // 60 solicitudes/minuto por IP. Los endpoints de pago/webhook ajustan su límite con @Throttle.
    ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 60 }] }),
    PrismaModule,
    CatalogModule,
    CheckoutModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}

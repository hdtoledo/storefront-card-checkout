import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CatalogModule } from '../catalog/catalog.module';
import type { Env } from '../config/env.schema';
import { CHECKOUT_CONFIG } from './application/checkout.config';
import { CreateTransactionUseCase } from './application/create-transaction.use-case';
import { GetTransactionUseCase } from './application/get-transaction.use-case';
import { PayTransactionUseCase } from './application/pay-transaction.use-case';
import { PAYMENT_GATEWAY } from './application/ports/payment-gateway.port';
import { SLEEPER } from './application/ports/sleeper.port';
import { TRANSACTION_REPOSITORY } from './application/ports/transaction.repository';
import { StaleTransactionSweeper } from './application/stale-transaction-sweeper.service';
import { TransactionReconciler } from './application/transaction-reconciler.service';
import { TransactionSettler } from './application/transaction-settler.service';
import { buildCheckoutConfig, buildGatewayConfig } from './checkout.providers';
import { HttpPaymentGateway } from './infrastructure/http-payment.gateway';
import { PrismaTransactionRepository } from './infrastructure/prisma-transaction.repository';
import { TimerSleeper } from './infrastructure/timer-sleeper';
import { GetQuoteUseCase } from './application/get-quote.use-case';
import { DeliveriesController } from './interface/deliveries.controller';
import { QuotesController } from './interface/quotes.controller';
import { TransactionsController } from './interface/transactions.controller';

type EnvConfig = ConfigService<Env, true>;

@Module({
  imports: [CatalogModule],
  controllers: [TransactionsController, DeliveriesController, QuotesController],
  providers: [
    GetQuoteUseCase,
    CreateTransactionUseCase,
    PayTransactionUseCase,
    GetTransactionUseCase,
    TransactionSettler,
    TransactionReconciler,
    StaleTransactionSweeper,
    { provide: TRANSACTION_REPOSITORY, useClass: PrismaTransactionRepository },
    { provide: SLEEPER, useClass: TimerSleeper },
    {
      provide: CHECKOUT_CONFIG,
      inject: [ConfigService],
      useFactory: (config: EnvConfig) =>
        buildCheckoutConfig({
          BASE_FEE_COP: config.get('BASE_FEE_COP', { infer: true }),
          DELIVERY_FEE_COP: config.get('DELIVERY_FEE_COP', { infer: true }),
        }),
    },
    {
      provide: PAYMENT_GATEWAY,
      inject: [ConfigService],
      useFactory: (config: EnvConfig) =>
        new HttpPaymentGateway(
          buildGatewayConfig({
            PAYMENT_API_URL: config.get('PAYMENT_API_URL', { infer: true }),
            PAYMENT_PUBLIC_KEY: config.get('PAYMENT_PUBLIC_KEY', { infer: true }),
            PAYMENT_PRIVATE_KEY: config.get('PAYMENT_PRIVATE_KEY', { infer: true }),
            PAYMENT_INTEGRITY_SECRET: config.get('PAYMENT_INTEGRITY_SECRET', { infer: true }),
          }),
        ),
    },
  ],
})
export class CheckoutModule {}

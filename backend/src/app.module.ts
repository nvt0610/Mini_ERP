import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { loggerParams } from './config/logger.config';
import { validateEnv } from './config/env.validation';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { RequestContextMiddleware } from './common/context/request-context.middleware';
import { AuthModule } from './modules/auth/auth.module';
import { BuyingModule } from './modules/buying/buying.module';
import { JobsModule } from './common/jobs/jobs.module';
import { MasterModule } from './modules/master/master.module';
import { NotificationModule } from './modules/notification/notification.module';
import { PaymentModule } from './modules/payment/payment.module';
import { ReportModule } from './modules/report/report.module';
import { SellingModule } from './modules/selling/selling.module';
import { StockModule } from './modules/stock/stock.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    LoggerModule.forRoot(loggerParams()),
    // Chống dò mật khẩu: giới hạn số lần gọi login/refresh theo IP (áp ở AuthController).
    ThrottlerModule.forRootAsync({
      useFactory: () => [
        {
          name: 'auth',
          ttl: 60_000,
          limit: Number(process.env.AUTH_RATE_LIMIT || 10),
        },
      ],
    }),
    PrismaModule,
    JobsModule,
    NotificationModule,
    AuthModule,
    MasterModule,
    StockModule,
    BuyingModule,
    SellingModule,
    PaymentModule,
    ReportModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware).forRoutes('*path');
  }
}

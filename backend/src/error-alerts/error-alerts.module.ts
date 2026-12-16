import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { EmailModule } from '../email/email.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ErrorAlertsFilter } from './error-alerts.filter';
import { ErrorAlertsService } from './error-alerts.service';

@Module({
  imports: [EmailModule, PrismaModule],
  providers: [
    ErrorAlertsService,
    { provide: APP_FILTER, useClass: ErrorAlertsFilter },
  ],
  exports: [ErrorAlertsService],
})
export class ErrorAlertsModule {}

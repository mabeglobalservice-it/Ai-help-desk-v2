import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { Request } from 'express';
import { ErrorAlertsService } from './error-alerts.service';

// Filtre global : la réponse reste exactement celle de Nest par défaut
// (BaseExceptionFilter). En plus, une erreur 5xx déclenche une alerte par
// courriel, envoyée en arrière-plan pour ne jamais ralentir la réponse.
@Catch()
@Injectable()
export class ErrorAlertsFilter extends BaseExceptionFilter {
  constructor(private readonly alerts: ErrorAlertsService) {
    super();
  }

  catch(exception: unknown, host: ArgumentsHost) {
    if (host.getType() === 'http') {
      const status =
        exception instanceof HttpException
          ? exception.getStatus()
          : HttpStatus.INTERNAL_SERVER_ERROR;
      if (status >= 500) {
        const request = host
          .switchToHttp()
          .getRequest<Request & { id?: unknown }>();
        void this.alerts.report({
          error: exception,
          statusCode: status,
          method: request.method,
          path: request.originalUrl ?? request.url,
          requestId:
            typeof request.id === 'string' || typeof request.id === 'number'
              ? String(request.id)
              : undefined,
        });
      }
    }
    super.catch(exception, host);
  }
}

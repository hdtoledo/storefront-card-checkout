import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

export interface ErrorBody {
  success: false;
  statusCode: number;
  error: string;
  message: string;
  code: string;
  timestamp: string;
  path: string;
  fieldErrors?: Record<string, string[]>;
}

interface StatusInfo {
  error: string;
  message: string;
  code: string;
}

const STATUS_INFO: Record<number, StatusInfo> = {
  400: { error: 'Bad Request', message: 'La solicitud no es válida.', code: 'BAD_REQUEST' },
  401: { error: 'Unauthorized', message: 'Autenticación requerida.', code: 'UNAUTHORIZED' },
  403: { error: 'Forbidden', message: 'No tienes permisos para esta acción.', code: 'FORBIDDEN' },
  404: {
    error: 'Not Found',
    message: 'El recurso solicitado no existe.',
    code: 'RESOURCE_NOT_FOUND',
  },
  409: { error: 'Conflict', message: 'La operación genera un conflicto.', code: 'CONFLICT' },
  422: {
    error: 'Unprocessable Entity',
    message: 'La operación no se puede ejecutar.',
    code: 'UNPROCESSABLE',
  },
  429: {
    error: 'Too Many Requests',
    message: 'Demasiadas solicitudes. Intenta de nuevo en un momento.',
    code: 'RATE_LIMITED',
  },
  500: {
    error: 'Internal Server Error',
    message: 'Ocurrió un error inesperado. Intenta de nuevo más tarde.',
    code: 'INTERNAL_ERROR',
  },
};

const FALLBACK_4XX: StatusInfo = STATUS_INFO[400];

/**
 * Filtro global: formato estándar de error, sin filtrar `error.message` ni
 * stack al cliente. El mensaje visible sale de una tabla controlada por
 * código HTTP; solo `code` y `fieldErrors` se aceptan desde excepciones
 * propias (validación y reglas de negocio).
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();

    const statusCode =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    const info = STATUS_INFO[statusCode] ?? (statusCode >= 500 ? STATUS_INFO[500] : FALLBACK_4XX);
    const custom = this.readCustom(exception);

    if (statusCode >= 500) {
      const stack = exception instanceof Error ? exception.stack : undefined;
      this.logger.error(`${request.method} ${this.safePath(request)} -> ${statusCode}`, stack);
    }

    const body: ErrorBody = {
      success: false,
      statusCode,
      error: info.error,
      message: info.message,
      code: statusCode >= 500 ? info.code : (custom.code ?? info.code),
      timestamp: new Date().toISOString(),
      path: this.safePath(request),
      ...(statusCode < 500 && custom.fieldErrors ? { fieldErrors: custom.fieldErrors } : {}),
    };

    response.status(statusCode).json(body);
  }

  private safePath(request: Request): string {
    return (request.originalUrl ?? request.url ?? '').split('?')[0] ?? '';
  }

  private readCustom(exception: unknown): { code?: string; fieldErrors?: Record<string, string[]> } {
    if (!(exception instanceof HttpException)) return {};
    const payload = exception.getResponse();
    if (typeof payload !== 'object' || payload === null) return {};
    const { code, fieldErrors } = payload as {
      code?: unknown;
      fieldErrors?: unknown;
    };
    return {
      code: typeof code === 'string' ? code : undefined,
      fieldErrors:
        typeof fieldErrors === 'object' && fieldErrors !== null
          ? (fieldErrors as Record<string, string[]>)
          : undefined,
    };
  }
}

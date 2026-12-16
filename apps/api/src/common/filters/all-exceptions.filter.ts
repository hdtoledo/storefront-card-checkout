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
  405: {
    error: 'Method Not Allowed',
    message: 'Método no permitido para este recurso.',
    code: 'METHOD_NOT_ALLOWED',
  },
  409: { error: 'Conflict', message: 'La operación genera un conflicto.', code: 'CONFLICT' },
  413: {
    error: 'Payload Too Large',
    message: 'El contenido enviado es demasiado grande.',
    code: 'PAYLOAD_TOO_LARGE',
  },
  415: {
    error: 'Unsupported Media Type',
    message: 'Tipo de contenido no soportado.',
    code: 'UNSUPPORTED_MEDIA_TYPE',
  },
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
  502: {
    error: 'Bad Gateway',
    message: 'Un servicio externo respondió con error. Intenta de nuevo más tarde.',
    code: 'UPSTREAM_ERROR',
  },
  503: {
    error: 'Service Unavailable',
    message: 'Servicio temporalmente no disponible. Intenta de nuevo más tarde.',
    code: 'SERVICE_UNAVAILABLE',
  },
  504: {
    error: 'Gateway Timeout',
    message: 'Un servicio externo tardó demasiado en responder.',
    code: 'UPSTREAM_TIMEOUT',
  },
};

const GENERIC_4XX: StatusInfo = {
  error: 'Client Error',
  message: 'La solicitud no se puede procesar.',
  code: 'BAD_REQUEST',
};

const CODE_PATTERN = /^[A-Z][A-Z0-9_]{0,63}$/;
const MAX_FIELD_ERROR_KEYS = 20;

/**
 * Filtro global: formato estándar de error, sin filtrar `error.message` ni
 * stack al cliente. El mensaje visible sale de una tabla controlada por
 * código HTTP; solo `code` y `fieldErrors` (con forma validada) se aceptan
 * desde excepciones propias (validación y reglas de negocio).
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();

    const statusCode = this.resolveStatus(exception);
    const info = STATUS_INFO[statusCode] ?? (statusCode >= 500 ? STATUS_INFO[500] : GENERIC_4XX);
    const path = this.safePath(request);

    if (statusCode >= 500) {
      const stack = exception instanceof Error ? exception.stack : undefined;
      this.logger.error(`${request.method} ${path} -> ${statusCode}`, stack);
    }

    const custom = statusCode < 500 ? this.readCustom(exception) : {};

    const body: ErrorBody = {
      success: false,
      statusCode,
      error: info.error,
      message: info.message,
      code: custom.code ?? info.code,
      timestamp: new Date().toISOString(),
      path,
      ...(custom.fieldErrors ? { fieldErrors: custom.fieldErrors } : {}),
    };

    response.status(statusCode).json(body);
  }

  /**
   * HttpException de Nest, o error 4xx "expuesto" de http-errors (body-parser:
   * 413, 415…). Cualquier otro error se trata como 500.
   */
  private resolveStatus(exception: unknown): number {
    if (exception instanceof HttpException) return exception.getStatus();
    if (typeof exception === 'object' && exception !== null) {
      const { status, expose } = exception as { status?: unknown; expose?: unknown };
      if (typeof status === 'number' && status >= 400 && status < 500 && expose === true) {
        return status;
      }
    }
    return HttpStatus.INTERNAL_SERVER_ERROR;
  }

  private safePath(request: Request): string {
    return (request.originalUrl ?? request.url ?? '').split('?')[0] ?? '';
  }

  private readCustom(exception: unknown): { code?: string; fieldErrors?: Record<string, string[]> } {
    if (!(exception instanceof HttpException)) return {};
    const payload = exception.getResponse();
    if (typeof payload !== 'object' || payload === null) return {};
    const { code, fieldErrors } = payload as { code?: unknown; fieldErrors?: unknown };
    return {
      code: typeof code === 'string' && CODE_PATTERN.test(code) ? code : undefined,
      fieldErrors: this.parseFieldErrors(fieldErrors),
    };
  }

  private parseFieldErrors(value: unknown): Record<string, string[]> | undefined {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
    const entries = Object.entries(value);
    if (entries.length === 0 || entries.length > MAX_FIELD_ERROR_KEYS) return undefined;
    const valid = entries.every(
      ([, messages]) =>
        Array.isArray(messages) && messages.every((message) => typeof message === 'string'),
    );
    return valid ? (value as Record<string, string[]>) : undefined;
  }
}

import { Controller, Get } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';

/**
 * Liveness para el balanceador y el contenedor. No toca la base de datos ni la pasarela: si una
 * dependencia cae, el proceso no debe reiniciarse en bucle. Se excluye del rate limit.
 */
@Controller('health')
@SkipThrottle()
export class HealthController {
  @Get()
  check(): { status: 'ok' } {
    return { status: 'ok' };
  }
}

import { setTimeout as delay } from 'node:timers/promises';
import type { Sleeper } from '../application/ports/sleeper.port';

export class TimerSleeper implements Sleeper {
  sleep(ms: number): Promise<void> {
    return delay(ms);
  }
}

import { TimerSleeper } from './timer-sleeper';

describe('TimerSleeper', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('resuelve solo después del tiempo indicado', async () => {
    const done = jest.fn();
    const promise = new TimerSleeper().sleep(1500).then(done);

    await jest.advanceTimersByTimeAsync(1499);
    expect(done).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(1);
    await promise;
    expect(done).toHaveBeenCalledTimes(1);
  });
});

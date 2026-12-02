import type { ApiCallFn } from 'grammy';
import { ChatRateLimiter, chatIdOf, telegramUserRateLimit } from './rate-limit';

describe('ChatRateLimiter', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('lets five calls through and holds the sixth until the window moves', async () => {
    jest.useFakeTimers();
    const limiter = new ChatRateLimiter();
    for (let i = 0; i < 5; i++) await limiter.take('42');

    let sixth = false;
    const pending = limiter.take('42').then(() => {
      sixth = true;
    });
    await jest.advanceTimersByTimeAsync(0);
    expect(sixth).toBe(false);

    await jest.advanceTimersByTimeAsync(5_000);
    await pending;
    expect(sixth).toBe(true);
  });

  it('does not make one user wait for another', async () => {
    jest.useFakeTimers();
    const limiter = new ChatRateLimiter();
    for (let i = 0; i < 5; i++) await limiter.take('1');
    await expect(limiter.take('2')).resolves.toBeUndefined();
  });

  it('counts a burst that starts together, not only calls that already returned', async () => {
    jest.useFakeTimers();
    const limiter = new ChatRateLimiter();
    const order: number[] = [];
    const tasks = Array.from({ length: 6 }, (_, i) => limiter.take('9').then(() => order.push(i)));

    await jest.advanceTimersByTimeAsync(0);
    expect(order).toEqual([0, 1, 2, 3, 4]);

    await jest.advanceTimersByTimeAsync(5_000);
    await Promise.all(tasks);
    expect(order).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('does not spend a slot when the wait is aborted', async () => {
    jest.useFakeTimers();
    const limiter = new ChatRateLimiter();
    for (let i = 0; i < 5; i++) await limiter.take('7');

    const controller = new AbortController();
    const pending = limiter.take('7', controller.signal);
    const rejected = pending.then(
      () => 'ok',
      () => 'aborted',
    );
    await jest.advanceTimersByTimeAsync(0);
    controller.abort();
    await expect(rejected).resolves.toBe('aborted');

    // Aborting the waiter does not free one of the five slots already taken.
    let seventh = false;
    const next = limiter.take('7').then(() => {
      seventh = true;
    });
    await jest.advanceTimersByTimeAsync(0);
    expect(seventh).toBe(false);

    await jest.advanceTimersByTimeAsync(5_000);
    await next;
    expect(seventh).toBe(true);
  });
});

describe('chatIdOf', () => {
  it('reads a numeric or string chat id', () => {
    expect(chatIdOf({ chat_id: 42 })).toBe('42');
    expect(chatIdOf({ chat_id: '-100' })).toBe('-100');
    expect(chatIdOf({})).toBeUndefined();
    expect(chatIdOf({ chat_id: null })).toBeUndefined();
    expect(chatIdOf(undefined)).toBeUndefined();
  });
});

describe('telegramUserRateLimit', () => {
  const sent = jest.fn(() => Promise.resolve({ ok: true as const, result: true }));
  // grammY's call type is generic; the mock stands in for every method.
  const prev = sent as unknown as ApiCallFn;

  beforeEach(() => sent.mockClear());

  it('sends straight away when the payload has no chat', async () => {
    const limit = telegramUserRateLimit();
    await limit(prev, 'getMe', {}, undefined);
    expect(sent).toHaveBeenCalledWith('getMe', {}, undefined);
  });

  it('holds the sixth send to the same chat', async () => {
    jest.useFakeTimers();
    const limit = telegramUserRateLimit();
    for (let i = 0; i < 5; i++) {
      await limit(prev, 'sendMessage', { chat_id: 5, text: 'hi' }, undefined);
    }
    expect(sent).toHaveBeenCalledTimes(5);

    let done = false;
    const pending = limit(prev, 'sendMessage', { chat_id: 5, text: 'hi' }, undefined).then(() => {
      done = true;
    });
    await jest.advanceTimersByTimeAsync(0);
    expect(done).toBe(false);

    await jest.advanceTimersByTimeAsync(5_000);
    await pending;
    expect(sent).toHaveBeenCalledTimes(6);
    jest.useRealTimers();
  });
});

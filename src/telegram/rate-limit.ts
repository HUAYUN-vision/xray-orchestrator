import type { Transformer } from 'grammy';

/** Telegram allows about 5 Bot API calls per 5 seconds to one user. */
export const TELEGRAM_USER_CALLS = 5;
export const TELEGRAM_USER_WINDOW_MS = 5_000;

/**
 * What the wait needs from an abort signal. grammY's signal is the
 * `abort-controller` polyfill: `aborted` plus listeners, no `reason`.
 * Node's own `AbortSignal` has those fields too, so both are accepted.
 */
type StopSignal = {
  readonly aborted: boolean;
};

/**
 * Sliding window per chat. Calls for one chat run one after another, so two
 * parallel sends cannot both pass the check. Chats do not wait for each other.
 * Calls with no `chat_id` (setWebhook, getMe, answerCallbackQuery) are not queued.
 */
export class ChatRateLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly tail = new Map<string, Promise<void>>();

  constructor(
    private readonly limit = TELEGRAM_USER_CALLS,
    private readonly windowMs = TELEGRAM_USER_WINDOW_MS,
    private readonly now: () => number = Date.now,
  ) {}

  async take(chatId: string, signal?: StopSignal): Promise<void> {
    const prev = this.tail.get(chatId) ?? Promise.resolve();
    const run = prev.then(() => this.acquire(chatId, signal));
    const settled = run.then(
      () => undefined,
      () => undefined,
    );
    this.tail.set(chatId, settled);
    void settled.then(() => {
      if (this.tail.get(chatId) === settled) this.tail.delete(chatId);
    });
    await run;
  }

  private async acquire(chatId: string, signal?: StopSignal): Promise<void> {
    for (;;) {
      throwIfAborted(signal);
      const now = this.now();
      const recent = (this.hits.get(chatId) ?? []).filter((t) => now - t < this.windowMs);
      if (recent.length < this.limit) {
        recent.push(now);
        this.hits.set(chatId, recent);
        return;
      }
      const waitMs = this.windowMs - (now - recent[0]);
      this.hits.set(chatId, recent);
      await delay(waitMs, signal);
    }
  }
}

/** `chat_id` of a Bot API payload, when the call is addressed to one chat. */
export function chatIdOf(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object' || !('chat_id' in payload)) return undefined;
  const chatId = payload.chat_id;
  if (typeof chatId === 'number' && Number.isFinite(chatId)) return String(chatId);
  if (typeof chatId === 'string' && chatId.length > 0) return chatId;
  return undefined;
}

/**
 * Queues outgoing calls so one user stays within Telegram's 5 / 5 s window.
 * Calls with no `chat_id` return `prev` directly: an `async` wrapper would add
 * a microtask to every startup call (`getMyName`, `setMyCommands`, …).
 */
export function telegramUserRateLimit(limiter = new ChatRateLimiter()): Transformer {
  return (prev, method, payload, signal) => {
    const chatId = chatIdOf(payload);
    if (!chatId) return prev(method, payload, signal);
    return limiter.take(chatId, signal).then(() => prev(method, payload, signal));
  };
}

function throwIfAborted(signal?: StopSignal): void {
  if (signal?.aborted) throw abortReason(signal);
}

function delay(ms: number, signal?: StopSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (!signal) {
      setTimeout(resolve, ms);
      return;
    }
    if (signal.aborted) {
      reject(abortReason(signal));
      return;
    }
    const timer = setTimeout(() => {
      off();
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortReason(signal));
    };
    const off = listenAbort(signal, onAbort);
  });
}

/** Polyfill and DOM signals both emit `abort`; their listener types differ. */
function listenAbort(signal: StopSignal, onAbort: () => void): () => void {
  const target = signal as unknown as {
    addEventListener(type: 'abort', listener: () => void, options?: { once?: boolean }): void;
    removeEventListener(type: 'abort', listener: () => void): void;
  };
  target.addEventListener('abort', onAbort, { once: true });
  return () => target.removeEventListener('abort', onAbort);
}

function abortReason(signal?: StopSignal): Error {
  if (signal && 'reason' in signal && signal.reason instanceof Error) return signal.reason;
  return new DOMException('The operation was aborted.', 'AbortError');
}

/**
 * Fixed-window request counter kept in memory. Each server instance counts on
 * its own, so this contains a single abusive visitor; it is not a distributed quota.
 */

type Window = { count: number; resetAt: number };

export type RateLimitDecision = { allowed: true } | { allowed: false; retryAfterSeconds: number };

export class RateLimiter {
  private readonly windows = new Map<string, Window>();

  constructor(
    private readonly windowMs: number,
    private readonly maxKeys = 10_000
  ) {}

  get size(): number {
    return this.windows.size;
  }

  consume(key: string, limit: number, now: number): RateLimitDecision {
    let current = this.windows.get(key);
    if (!current || current.resetAt <= now) {
      this.windows.delete(key);
      this.makeRoom(now);
      current = { count: 0, resetAt: now + this.windowMs };
      this.windows.set(key, current);
    }
    if (current.count >= limit) {
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)) };
    }
    current.count += 1;
    return { allowed: true };
  }

  clear() {
    this.windows.clear();
  }

  /** The map is ordered by window start, so the first key is the oldest. */
  private makeRoom(now: number) {
    for (const [key, { resetAt }] of this.windows) {
      if (resetAt > now && this.windows.size < this.maxKeys) {
        return;
      }
      this.windows.delete(key);
    }
  }
}

const WINDOW_MS = 60_000;
/** A dashboard load makes about 11 requests. */
const REQUESTS_PER_CLIENT = 120;
/** Without a trusted address all visitors share one counter, so it only caps the total load. */
const REQUESTS_WITHOUT_IDENTITY = 1_200;

const limiter = new RateLimiter(WINDOW_MS);

export function checkRateLimit(clientKey: string | null): RateLimitDecision {
  return clientKey
    ? limiter.consume(`client:${clientKey}`, REQUESTS_PER_CLIENT, Date.now())
    : limiter.consume("shared", REQUESTS_WITHOUT_IDENTITY, Date.now());
}

export function resetRateLimits() {
  limiter.clear();
}

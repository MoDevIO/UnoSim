export interface WebSocketConnectionLimits {
  /** Open connections of one subject. */
  readonly perSubject: number;
  /** Open connections of the whole server. */
  readonly total: number;
  /** New connections of one subject in any window of one minute. */
  readonly ratePerMinute: number;
}

export type ConnectionRefusal = "subject-limit" | "total-limit" | "rate-limit";

const RATE_WINDOW_MS = 60_000;

/**
 * Bounds how many WebSocket connections a subject may hold and open, and how many the server holds.
 * `verifyClient` asks before the upgrade; the connection handler tells when a connection opens and closes.
 */
export class WebSocketConnectionLimiter {
  private readonly open = new Map<string, number>();
  private readonly attempts = new Map<string, number[]>();
  private total = 0;

  constructor(
    private readonly limits: WebSocketConnectionLimits,
    private readonly now: () => number = Date.now,
  ) {}

  /** Records the attempt and returns why it is refused, or undefined when it may proceed. */
  check(subject: string): ConnectionRefusal | undefined {
    const now = this.now();
    const recent = (this.attempts.get(subject) ?? []).filter((at) => now - at < RATE_WINDOW_MS);
    if (recent.length >= this.limits.ratePerMinute) {
      this.attempts.set(subject, recent);
      return "rate-limit";
    }
    if ((this.open.get(subject) ?? 0) >= this.limits.perSubject) return "subject-limit";
    if (this.total >= this.limits.total) return "total-limit";
    recent.push(now);
    this.attempts.set(subject, recent);
    this.sweep(now);
    return undefined;
  }

  opened(subject: string): void {
    this.open.set(subject, (this.open.get(subject) ?? 0) + 1);
    this.total += 1;
  }

  closed(subject: string): void {
    const count = (this.open.get(subject) ?? 0) - 1;
    if (count > 0) this.open.set(subject, count);
    else this.open.delete(subject);
    this.total = Math.max(0, this.total - 1);
  }

  /** Forgets subjects whose attempts are all older than the window, so idle subjects do not accumulate. */
  private sweep(now: number): void {
    if (this.attempts.size < 1_000) return;
    for (const [subject, times] of this.attempts) {
      if (times.every((at) => now - at >= RATE_WINDOW_MS)) this.attempts.delete(subject);
    }
  }
}

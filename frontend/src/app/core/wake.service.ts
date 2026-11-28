import { Injectable, signal } from '@angular/core';

/** A request waiting this long means the free server is probably waking up. */
const SLOW_AFTER_MS = 6000;

/** Tracks requests the screen is waiting on, to show the loading screen when they drag on. */
@Injectable({ providedIn: 'root' })
export class WakeService {
  private waiting = new Map<number, number>();
  private next = 0;
  private timer?: ReturnType<typeof setInterval>;
  /** When the slow wait began, or null when nothing is slow. */
  readonly since = signal<number | null>(null);

  /** Returns a function to call when the request finishes. */
  track(): () => void {
    const id = ++this.next;
    this.waiting.set(id, Date.now());
    this.timer ??= setInterval(() => this.check(), 500);
    return () => {
      this.waiting.delete(id);
      this.check();
    };
  }

  private check() {
    const oldest = Math.min(...this.waiting.values());
    const slow = this.waiting.size > 0 && Date.now() - oldest >= SLOW_AFTER_MS;
    if (slow && this.since() === null) this.since.set(oldest);
    if (!slow && this.since() !== null) this.since.set(null);
    if (!this.waiting.size) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }
}

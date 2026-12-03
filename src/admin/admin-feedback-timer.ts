/**
 * Shared auto-dismiss timer for transient admin feedback messages.
 */
export class AdminFeedbackTimer {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly delayMs: number;
  private readonly onExpire: () => void;

  constructor(delayMs: number, onExpire: () => void) {
    this.delayMs = delayMs;
    this.onExpire = onExpire;
  }

  public schedule(): void {
    this.clear();
    const handle = setTimeout(() => {
      this.timer = null;
      this.onExpire();
    }, this.delayMs);
    if (
      typeof handle === "object" &&
      handle !== null &&
      "unref" in handle &&
      typeof (handle as { unref?: unknown }).unref === "function"
    ) {
      (handle as { unref: () => void }).unref();
    }
    this.timer = handle;
  }

  public clear(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}

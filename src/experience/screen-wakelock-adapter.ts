export interface WakeLockSentinelLike {
  readonly released?: boolean;
  release(): Promise<void> | void;
}

export interface NavigatorWakeLockPort {
  request(type: "screen"): Promise<WakeLockSentinelLike>;
}

export interface SceneWakeLockHost {
  wakelock?: {
    request: () => Promise<void> | void;
    release: () => Promise<void> | void;
  };
}

export interface ScreenWakeLockAdapterOptions {
  readonly wakeLock?: NavigatorWakeLockPort | null;
  readonly getVisibilityState?: () => DocumentVisibilityState;
  readonly addVisibilityListener?: (handler: () => void) => () => void;
}

const WAKE_LOCK_SCREEN_TYPE = "screen" as const;

function resolveDefaultWakeLock(): NavigatorWakeLockPort | undefined {
  if (typeof navigator === "undefined") {
    return undefined;
  }
  const candidate = (navigator as Navigator & { wakeLock?: NavigatorWakeLockPort })
    .wakeLock;
  return candidate && typeof candidate.request === "function"
    ? candidate
    : undefined;
}

function resolveDefaultVisibilityState(): DocumentVisibilityState {
  if (typeof document === "undefined") {
    return "visible";
  }
  return document.visibilityState;
}

function defaultAddVisibilityListener(handler: () => void): () => void {
  if (typeof document === "undefined") {
    return () => {};
  }
  document.addEventListener("visibilitychange", handler);
  return () => {
    document.removeEventListener("visibilitychange", handler);
  };
}

/**
 * Composable Screen Wake Lock adapter backed by standard navigator.wakeLock
 * (iOS Safari 16.4+ / Android Chrome) with silent degradation on unsupported runtimes.
 */
export class ScreenWakeLockAdapter {
  private readonly wakeLock: NavigatorWakeLockPort | null | undefined;
  private readonly getVisibilityState: () => DocumentVisibilityState;
  private readonly addVisibilityListener: (handler: () => void) => () => void;
  private sentinel: WakeLockSentinelLike | null = null;
  private active = false;
  private unsubscribeVisibility: (() => void) | null = null;

  constructor(options: ScreenWakeLockAdapterOptions = {}) {
    this.wakeLock =
      "wakeLock" in options ? options.wakeLock : resolveDefaultWakeLock();
    this.getVisibilityState =
      options.getVisibilityState ?? resolveDefaultVisibilityState;
    this.addVisibilityListener =
      options.addVisibilityListener ?? defaultAddVisibilityListener;
  }

  public async request(): Promise<void> {
    this.active = true;
    if (!this.unsubscribeVisibility) {
      this.unsubscribeVisibility = this.addVisibilityListener(() => {
        if (this.active && this.getVisibilityState() === "visible") {
          void this.acquireSentinel();
        }
      });
    }
    await this.acquireSentinel();
  }

  public async release(): Promise<void> {
    this.active = false;
    if (this.unsubscribeVisibility) {
      this.unsubscribeVisibility();
      this.unsubscribeVisibility = null;
    }
    const current = this.sentinel;
    this.sentinel = null;
    if (current) {
      try {
        await Promise.resolve(current.release());
      } catch {
        // Ignore wake lock release errors when document already lost visibility
      }
    }
  }

  private async acquireSentinel(): Promise<void> {
    if (!this.wakeLock || typeof this.wakeLock.request !== "function") {
      return;
    }
    try {
      this.sentinel = await this.wakeLock.request(WAKE_LOCK_SCREEN_TYPE);
    } catch {
      // Ignore permission/battery-saver rejections silently
    }
  }
}

/**
 * Neutralizes A-Frame 1.8's legacy iOSWakeLock (which reloads '/' every 15 seconds)
 * by releasing any existing handle and binding the safe ScreenWakeLockAdapter in its place.
 */
export function neutralizeLegacyAFrameWakeLock(
  sceneEl: SceneWakeLockHost | null | undefined,
  adapter: ScreenWakeLockAdapter = new ScreenWakeLockAdapter(),
): ScreenWakeLockAdapter {
  if (!sceneEl) {
    return adapter;
  }
  const existing = sceneEl.wakelock;
  if (existing && existing !== adapter && typeof existing.release === "function") {
    try {
      void existing.release();
    } catch {
      // Ignore legacy wakelock release errors
    }
  }
  sceneEl.wakelock = {
    request: () => adapter.request(),
    release: () => adapter.release(),
  };
  return adapter;
}

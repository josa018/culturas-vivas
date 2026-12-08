export interface ViewportOrientationState {
  readonly isPortrait: boolean;
  readonly isTouchViewport: boolean;
  readonly width?: number;
  readonly height?: number;
}

export interface LandscapeGuardSnapshot extends ViewportOrientationState {
  readonly active: boolean;
  readonly shouldShowPortraitGuard: boolean;
}

export interface FullscreenAdapter {
  requestFullscreen(): Promise<void> | void;
  exitFullscreen(): Promise<void> | void;
  isFullscreen(): boolean;
}

export interface ScreenOrientationAdapter {
  lockLandscape(): Promise<void> | void;
  unlock(): void;
}

export interface ViewportOrientationSource {
  getState(): ViewportOrientationState;
  subscribe(listener: (state: ViewportOrientationState) => void): () => void;
}

export interface LandscapeOrientationControllerOptions {
  readonly fullscreen?: FullscreenAdapter;
  readonly orientation?: ScreenOrientationAdapter;
  readonly viewport?: ViewportOrientationSource;
}

const TOUCH_VIEWPORT_MAX_WIDTH_PX = 900;

function createBrowserFullscreenAdapter(): FullscreenAdapter {
  return {
    requestFullscreen(): Promise<void> | void {
      if (typeof document === "undefined") {
        return;
      }
      const root = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      if (typeof root.requestFullscreen === "function") {
        return root.requestFullscreen();
      }
      if (typeof root.webkitRequestFullscreen === "function") {
        return root.webkitRequestFullscreen();
      }
    },
    exitFullscreen(): Promise<void> | void {
      if (typeof document === "undefined") {
        return;
      }
      const doc = document as Document & {
        webkitExitFullscreen?: () => Promise<void> | void;
      };
      if (typeof doc.exitFullscreen === "function") {
        return doc.exitFullscreen();
      }
      if (typeof doc.webkitExitFullscreen === "function") {
        return doc.webkitExitFullscreen();
      }
    },
    isFullscreen(): boolean {
      if (typeof document === "undefined") {
        return false;
      }
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
      };
      return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
    },
  };
}

function createBrowserOrientationAdapter(): ScreenOrientationAdapter {
  return {
    lockLandscape(): Promise<void> | void {
      if (typeof screen === "undefined") {
        return;
      }
      const orientation = screen.orientation as
        | (ScreenOrientation & { lock?: (orientation: string) => Promise<void> })
        | undefined;
      if (orientation && typeof orientation.lock === "function") {
        return orientation.lock("landscape");
      }
    },
    unlock(): void {
      if (typeof screen === "undefined") {
        return;
      }
      if (screen.orientation && typeof screen.orientation.unlock === "function") {
        try {
          screen.orientation.unlock();
        } catch {
          // Ignore browsers that reject unlock outside locked state
        }
      }
    },
  };
}

function readBrowserViewportState(): ViewportOrientationState {
  if (typeof window === "undefined") {
    return { isPortrait: false, isTouchViewport: false };
  }
  const width = window.innerWidth || 0;
  const height = window.innerHeight || 0;
  const isPortrait = height > width && width > 0;
  const isCoarsePointer =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(pointer: coarse)").matches
      : false;
  const isTouchViewport =
    isCoarsePointer ||
    (width > 0 && Math.min(width, height) <= TOUCH_VIEWPORT_MAX_WIDTH_PX);
  return { isPortrait, isTouchViewport, width, height };
}

export function createBrowserViewportSource(): ViewportOrientationSource {
  return {
    getState: readBrowserViewportState,
    subscribe(listener: (state: ViewportOrientationState) => void): () => void {
      if (typeof window === "undefined") {
        return () => {};
      }
      const handleChange = () => {
        listener(readBrowserViewportState());
      };
      window.addEventListener("resize", handleChange);
      window.addEventListener("orientationchange", handleChange);
      if (typeof document !== "undefined") {
        document.addEventListener("fullscreenchange", handleChange);
        document.addEventListener("webkitfullscreenchange", handleChange);
      }
      return () => {
        window.removeEventListener("resize", handleChange);
        window.removeEventListener("orientationchange", handleChange);
        if (typeof document !== "undefined") {
          document.removeEventListener("fullscreenchange", handleChange);
          document.removeEventListener("webkitfullscreenchange", handleChange);
        }
      };
    },
  };
}

/**
 * Composed hybrid landscape controller for 2D touch experience:
 * attempts native fullscreen + landscape lock where supported (Android)
 * and tracks Portrait Guard visibility for iOS and non-fullscreen fallbacks.
 */
export class LandscapeOrientationController {
  private readonly fullscreen: FullscreenAdapter;
  private readonly orientation: ScreenOrientationAdapter;
  private readonly viewport: ViewportOrientationSource;
  private readonly listeners = new Set<
    (snapshot: LandscapeGuardSnapshot, previousGuardVisible: boolean) => void
  >();
  private unsubscribeViewport: (() => void) | null = null;
  private active = false;
  private activationEpoch = 0;
  private currentViewport: ViewportOrientationState;
  private lastGuardVisible = false;

  constructor(options: LandscapeOrientationControllerOptions = {}) {
    this.fullscreen = options.fullscreen ?? createBrowserFullscreenAdapter();
    this.orientation = options.orientation ?? createBrowserOrientationAdapter();
    this.viewport = options.viewport ?? createBrowserViewportSource();
    this.currentViewport = this.viewport.getState();
  }

  public getSnapshot(): LandscapeGuardSnapshot {
    const shouldShowPortraitGuard =
      this.active &&
      this.currentViewport.isTouchViewport &&
      this.currentViewport.isPortrait;
    return {
      ...this.currentViewport,
      active: this.active,
      shouldShowPortraitGuard,
    };
  }

  public subscribe(
    listener: (
      snapshot: LandscapeGuardSnapshot,
      previousGuardVisible: boolean,
    ) => void,
  ): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public async activate2D(): Promise<void> {
    const epoch = ++this.activationEpoch;
    this.active = true;
    this.currentViewport = this.viewport.getState();

    if (!this.unsubscribeViewport) {
      this.unsubscribeViewport = this.viewport.subscribe((nextState) => {
        this.currentViewport = nextState;
        this.emit();
      });
    }

    this.emit();

    try {
      await Promise.resolve(this.fullscreen.requestFullscreen());
    } catch {
      // Best-effort: iOS Safari or non-gesture contexts may reject fullscreen
    }

    // Abort if deactivate() ran while requestFullscreen() was still pending.
    if (!this.active || this.activationEpoch !== epoch) {
      await this.releaseFullscreenAndOrientation();
      return;
    }

    try {
      await Promise.resolve(this.orientation.lockLandscape());
    } catch {
      // Best-effort: iOS Safari does not support screen.orientation.lock
    }

    if (!this.active || this.activationEpoch !== epoch) {
      await this.releaseFullscreenAndOrientation();
      return;
    }

    this.currentViewport = this.viewport.getState();
    this.emit();
  }

  /**
   * Activates Portrait Guard monitoring for iOS/mobile Cardboard VR sessions
   * without invoking unsupported Fullscreen or Screen Orientation lock APIs.
   */
  public activateVrFallback(): void {
    this.activationEpoch += 1;
    this.active = true;
    this.currentViewport = this.viewport.getState();

    if (!this.unsubscribeViewport) {
      this.unsubscribeViewport = this.viewport.subscribe((nextState) => {
        this.currentViewport = nextState;
        this.emit();
      });
    }

    this.emit();
  }

  public async deactivate(): Promise<void> {
    const wasActive = this.active;
    this.activationEpoch += 1;
    this.active = false;

    if (this.unsubscribeViewport) {
      this.unsubscribeViewport();
      this.unsubscribeViewport = null;
    }

    // Emit immediately so the Portrait Guard hides synchronously on exit
    this.emit();

    if (wasActive || this.fullscreen.isFullscreen()) {
      await this.releaseFullscreenAndOrientation();
    }
  }

  private async releaseFullscreenAndOrientation(): Promise<void> {
    try {
      this.orientation.unlock();
    } catch {
      // Ignore unlock errors on unsupported runtimes
    }

    if (this.fullscreen.isFullscreen()) {
      try {
        await Promise.resolve(this.fullscreen.exitFullscreen());
      } catch {
        // Ignore exitFullscreen errors
      }
    }
  }

  private emit(): void {
    const snapshot = this.getSnapshot();
    const prev = this.lastGuardVisible;
    this.lastGuardVisible = snapshot.shouldShowPortraitGuard;
    for (const listener of this.listeners) {
      listener(snapshot, prev);
    }
  }
}

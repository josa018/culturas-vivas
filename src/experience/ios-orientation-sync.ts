import { CARDBOARD_STEREO_TOKENS } from "./constants";

export interface ScreenOrientationAngleInput {
  readonly screenOrientationAngle?: number;
  readonly windowOrientation?: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
}

export interface MagicWindowControlsLike {
  screenOrientation?: number;
  update?: () => void;
}

export interface IosOrientationSyncOptions {
  readonly readAngle?: () => number;
  readonly getMagicWindowControls?: () => MagicWindowControlsLike | null;
  readonly resizeScene?: () => void;
  readonly subscribeEvent?: (
    eventName: "orientationchange" | "resize",
    handler: () => void,
  ) => () => void;
  readonly delayMs?: number;
}

/**
 * Pure seam resolving physical screen orientation angle while guarding against
 * iOS 17/18 Safari reporting a stale 0 angle mid-landscape transition.
 */
export function resolveSafeScreenOrientationAngle(
  input: ScreenOrientationAngleInput,
): number {
  const isLandscapeViewport =
    Number.isFinite(input.viewportWidth) &&
    Number.isFinite(input.viewportHeight) &&
    input.viewportWidth > input.viewportHeight;

  if (
    typeof input.screenOrientationAngle === "number" &&
    Number.isFinite(input.screenOrientationAngle)
  ) {
    if (input.screenOrientationAngle === 0 && isLandscapeViewport) {
      return CARDBOARD_STEREO_TOKENS.DEFAULT_LANDSCAPE_ANGLE_DEG;
    }
    return input.screenOrientationAngle;
  }

  if (
    typeof input.windowOrientation === "number" &&
    Number.isFinite(input.windowOrientation)
  ) {
    if (input.windowOrientation === 0 && isLandscapeViewport) {
      return CARDBOARD_STEREO_TOKENS.DEFAULT_LANDSCAPE_ANGLE_DEG;
    }
    return input.windowOrientation;
  }

  return isLandscapeViewport
    ? CARDBOARD_STEREO_TOKENS.DEFAULT_LANDSCAPE_ANGLE_DEG
    : CARDBOARD_STEREO_TOKENS.DEFAULT_PORTRAIT_ANGLE_DEG;
}

function readBrowserSafeOrientationAngle(): number {
  if (typeof window === "undefined") {
    return CARDBOARD_STEREO_TOKENS.DEFAULT_PORTRAIT_ANGLE_DEG;
  }
  const screenAngle =
    typeof screen !== "undefined" &&
    screen.orientation &&
    typeof screen.orientation.angle === "number"
      ? screen.orientation.angle
      : undefined;
  const legacyWindowOrientation = (
    window as Window & { orientation?: number }
  ).orientation;
  return resolveSafeScreenOrientationAngle({
    screenOrientationAngle: screenAngle,
    windowOrientation:
      typeof legacyWindowOrientation === "number"
        ? legacyWindowOrientation
        : undefined,
    viewportWidth: window.innerWidth || 0,
    viewportHeight: window.innerHeight || 0,
  });
}

function defaultSubscribeWindowEvent(
  eventName: "orientationchange" | "resize",
  handler: () => void,
): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  window.addEventListener(eventName, handler);
  return () => {
    window.removeEventListener(eventName, handler);
  };
}

/**
 * Composable orientation resynchronizer for iOS Safari 17/18+ layout settle delays.
 */
export class IosOrientationSync {
  private readonly readAngle: () => number;
  private readonly getMagicWindowControls: () => MagicWindowControlsLike | null;
  private readonly resizeScene: () => void;
  private readonly subscribeEvent: (
    eventName: "orientationchange" | "resize",
    handler: () => void,
  ) => () => void;
  private readonly delayMs: number;
  private unsubscribers: Array<() => void> = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private active = false;

  constructor(options: IosOrientationSyncOptions = {}) {
    this.readAngle = options.readAngle ?? readBrowserSafeOrientationAngle;
    this.getMagicWindowControls =
      options.getMagicWindowControls ?? (() => null);
    this.resizeScene = options.resizeScene ?? (() => {});
    this.subscribeEvent =
      options.subscribeEvent ?? defaultSubscribeWindowEvent;
    this.delayMs =
      options.delayMs ?? CARDBOARD_STEREO_TOKENS.ORIENTATION_RESYNC_DELAY_MS;
  }

  public start(): void {
    if (this.active) {
      return;
    }
    this.active = true;
    const schedule = () => {
      this.scheduleResync();
    };
    this.unsubscribers = [
      this.subscribeEvent("orientationchange", schedule),
      this.subscribeEvent("resize", schedule),
    ];
  }

  public syncNow(): void {
    const angle = this.readAngle();
    const controls = this.getMagicWindowControls();
    if (controls) {
      controls.screenOrientation = angle;
      controls.update?.();
    }
    this.resizeScene();
  }

  public stop(): void {
    this.active = false;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers = [];
  }

  private scheduleResync(): void {
    if (!this.active) {
      return;
    }
    if (this.timer !== null) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      if (!this.active) {
        return;
      }
      this.syncNow();
    }, this.delayMs);
  }
}

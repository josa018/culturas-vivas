import {
  CARDBOARD_STEREO_TOKENS,
  MOTION_PERMISSION_STATE,
  type MotionPermissionState,
} from "./constants";

export type DeviceOrientationPermissionRequester = () => Promise<string>;

export interface MotionPermissionSceneTarget {
  emit?: (eventName: string, detail?: unknown, bubbles?: boolean) => void;
  dispatchEvent?: (event: Event) => boolean;
}

export interface MotionPermissionControllerOptions {
  readonly requestPermission?: DeviceOrientationPermissionRequester;
  readonly isSecureContext?: () => boolean;
}

const PERMISSION_GRANTED_VALUE = "granted";

function resolveDefaultRequester():
  | DeviceOrientationPermissionRequester
  | undefined {
  if (typeof DeviceOrientationEvent === "undefined") {
    return undefined;
  }
  const ctor = DeviceOrientationEvent as unknown as {
    requestPermission?: DeviceOrientationPermissionRequester;
  };
  return typeof ctor.requestPermission === "function"
    ? () => ctor.requestPermission!()
    : undefined;
}

function resolveDefaultSecureContext(): boolean {
  if (typeof window === "undefined") {
    return true;
  }
  return window.isSecureContext !== false;
}

function resolveDefaultSceneTarget(): MotionPermissionSceneTarget | null {
  if (typeof document === "undefined") {
    return null;
  }
  return document.querySelector("a-scene") as MotionPermissionSceneTarget | null;
}

function emitOrientationPermissionGranted(
  sceneEl: MotionPermissionSceneTarget | null,
): void {
  if (!sceneEl) {
    return;
  }
  const eventName = CARDBOARD_STEREO_TOKENS.DEVICE_ORIENTATION_GRANTED_EVENT;
  if (typeof sceneEl.emit === "function") {
    sceneEl.emit(eventName);
    return;
  }
  if (typeof sceneEl.dispatchEvent === "function" && typeof Event !== "undefined") {
    sceneEl.dispatchEvent(new Event(eventName));
  }
}

export function isMotionPermissionAllowed(
  state: MotionPermissionState,
): boolean {
  return (
    state === MOTION_PERMISSION_STATE.GRANTED ||
    state === MOTION_PERMISSION_STATE.NOT_REQUIRED
  );
}

/**
 * Composable controller acquiring iOS 13+ DeviceOrientationEvent permissions
 * synchronously within a trusted user-gesture call stack.
 */
export class MotionPermissionController {
  private readonly requestPermissionFn:
    | DeviceOrientationPermissionRequester
    | undefined;
  private readonly isSecureContextFn: () => boolean;
  private lastState: MotionPermissionState | null = null;

  constructor(options: MotionPermissionControllerOptions = {}) {
    this.requestPermissionFn =
      "requestPermission" in options
        ? options.requestPermission
        : resolveDefaultRequester();
    this.isSecureContextFn =
      options.isSecureContext ?? resolveDefaultSecureContext;
  }

  public getLastState(): MotionPermissionState | null {
    return this.lastState;
  }

  public requiresExplicitPermission(): boolean {
    return typeof this.requestPermissionFn === "function";
  }

  public isSecureContext(): boolean {
    return this.isSecureContextFn();
  }

  /**
   * Invokes DeviceOrientationEvent.requestPermission() synchronously before any await
   * so iOS Safari preserves the user-gesture activation token.
   */
  public requestFromUserGesture(
    sceneEl: MotionPermissionSceneTarget | null = resolveDefaultSceneTarget(),
  ): Promise<MotionPermissionState> {
    if (!this.isSecureContextFn()) {
      this.lastState = MOTION_PERMISSION_STATE.INSECURE_CONTEXT;
      return Promise.resolve(this.lastState);
    }

    if (typeof this.requestPermissionFn !== "function") {
      this.lastState = MOTION_PERMISSION_STATE.NOT_REQUIRED;
      return Promise.resolve(this.lastState);
    }

    let permissionPromise: Promise<string>;
    try {
      permissionPromise = this.requestPermissionFn();
    } catch {
      this.lastState = MOTION_PERMISSION_STATE.ERROR;
      return Promise.resolve(this.lastState);
    }

    return permissionPromise
      .then((result) => {
        if (result === PERMISSION_GRANTED_VALUE) {
          this.lastState = MOTION_PERMISSION_STATE.GRANTED;
          emitOrientationPermissionGranted(sceneEl);
          return this.lastState;
        }
        this.lastState = MOTION_PERMISSION_STATE.DENIED;
        return this.lastState;
      })
      .catch(() => {
        this.lastState = MOTION_PERMISSION_STATE.ERROR;
        return this.lastState;
      });
  }
}

let sharedMotionPermissionController: MotionPermissionController | null = null;

export function getSharedMotionPermissionController(): MotionPermissionController {
  if (!sharedMotionPermissionController) {
    sharedMotionPermissionController = new MotionPermissionController();
  }
  return sharedMotionPermissionController;
}

const CLICKABLE_CLASS = "clickable";

interface GlobalAFrameRuntime {
  AFRAME?: {
    THREE?: unknown;
    registerComponent?: (name: string, definition: unknown) => void;
    components?: Record<string, unknown>;
  };
  THREE?: unknown;
}

/**
 * Returns true when the A-Frame runtime global is present in the current window/worker.
 */
export function isAFrameActive(): boolean {
  return (
    typeof (globalThis as unknown as GlobalAFrameRuntime).AFRAME !== "undefined"
  );
}

/**
 * Resolves the active Three.js namespace from `AFRAME.THREE` with fallback to `globalThis.THREE`.
 */
export function resolveThreeRuntime<T = Record<string, unknown>>():
  | T
  | undefined {
  const g = globalThis as unknown as GlobalAFrameRuntime;
  return (g.AFRAME?.THREE ?? g.THREE) as T | undefined;
}

/**
 * Registers an A-Frame component when `AFRAME.registerComponent` is available.
 * Safe no-op in headless DOM tests where A-Frame is absent.
 */
export function registerAFrameComponent(
  name: string,
  definition: unknown,
  options?: { skipIfRegistered?: boolean },
): boolean {
  const globalAframe = (globalThis as unknown as GlobalAFrameRuntime).AFRAME;
  if (globalAframe && typeof globalAframe.registerComponent === "function") {
    if (options?.skipIfRegistered !== false && globalAframe.components?.[name]) {
      return false;
    }
    globalAframe.registerComponent(name, definition);
    return true;
  }
  return false;
}

/**
 * Adds or removes the `clickable` raycaster class while preserving all other classes.
 */
export function setElementClickable(el: HTMLElement, enabled: boolean): void {
  const current = el.getAttribute("class") ?? "";
  const filtered = current
    .split(/\s+/)
    .filter((cls) => cls.length > 0 && cls !== CLICKABLE_CLASS);
  if (enabled) {
    filtered.push(CLICKABLE_CLASS);
  }
  el.setAttribute("class", filtered.join(" "));
}

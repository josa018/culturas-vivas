import { PWA_SHELL_TOKENS } from "./constants";

export interface ServiceWorkerRegistrationLike {
  readonly scope?: string;
}

export interface ServiceWorkerContainerAdapter {
  register(
    scriptURL: string,
    options?: { scope?: string },
  ): Promise<ServiceWorkerRegistrationLike>;
}

function resolveDefaultServiceWorkerContainer():
  | ServiceWorkerContainerAdapter
  | undefined {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return undefined;
  }
  const sw = navigator.serviceWorker;
  return sw && typeof sw.register === "function" ? sw : undefined;
}

/**
 * Registers the Culturas Vivas PWA service worker safely over an injectable boundary.
 */
export async function registerPwaServiceWorker(
  container?: ServiceWorkerContainerAdapter | null,
): Promise<ServiceWorkerRegistrationLike | null> {
  const target =
    arguments.length > 0 ? container : resolveDefaultServiceWorkerContainer();
  if (!target || typeof target.register !== "function") {
    return null;
  }
  try {
    return await target.register(PWA_SHELL_TOKENS.SERVICE_WORKER_PATH, {
      scope: PWA_SHELL_TOKENS.SERVICE_WORKER_SCOPE,
    });
  } catch {
    return null;
  }
}

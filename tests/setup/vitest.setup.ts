import { afterEach, beforeEach, vi } from "vitest";

const UNMOCKED_FETCH_ERROR_PREFIX = "Unmocked fetch blocked in test:";

function resolveRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") {
    return input;
  }
  if (input instanceof URL) {
    return input.toString();
  }
  if (typeof input === "object" && input !== null && "url" in input && typeof input.url === "string") {
    return input.url;
  }
  return String(input);
}

function createBlockedFetch(): typeof fetch {
  return vi.fn(async (input: RequestInfo | URL): Promise<Response> => {
    const url = resolveRequestUrl(input);
    throw new TypeError(`${UNMOCKED_FETCH_ERROR_PREFIX} ${url}`);
  }) as unknown as typeof fetch;
}

// Replace happy-dom's live fetch at module load so vi.unstubAllGlobals() in afterEach
// never restores a live socket fetch while async teardown microtasks/timers drain.
const defaultBlockedFetch = createBlockedFetch();
globalThis.fetch = defaultBlockedFetch;
if (typeof window !== "undefined") {
  window.fetch = defaultBlockedFetch;
}

beforeEach(() => {
  vi.stubGlobal("fetch", createBlockedFetch());
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (typeof sessionStorage !== "undefined") {
    sessionStorage.clear();
  }
  if (typeof localStorage !== "undefined") {
    localStorage.clear();
  }
});

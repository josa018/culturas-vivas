import {
  PWA_CACHE_TOKENS,
  SW_ROUTE_STRATEGY,
  type SwRouteStrategy,
} from "./constants";

const HTTP_METHOD_GET = "GET";

export interface SwRouteClassificationInput {
  readonly url: string;
  readonly method: string;
  readonly origin: string;
  readonly pathname: string;
  readonly destination?: string;
  readonly knownMediaOrigins?: readonly string[];
}

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function hasMediaExtension(pathname: string): boolean {
  const lowerPath = pathname.toLowerCase();
  return PWA_CACHE_TOKENS.MEDIA_FILE_EXTENSIONS.some((ext) =>
    lowerPath.endsWith(ext),
  );
}

function resolveRequestOrigin(rawUrl: string, fallbackOrigin: string): string {
  try {
    return new URL(rawUrl, fallbackOrigin).origin;
  } catch {
    return "";
  }
}

/**
 * Pure Service Worker request router that classifies every fetch into a strict caching strategy.
 */
export function classifySwRequest(
  input: SwRouteClassificationInput,
): SwRouteStrategy {
  if (input.method.toUpperCase() !== HTTP_METHOD_GET) {
    return SW_ROUTE_STRATEGY.NETWORK_ONLY;
  }

  const requestOrigin = resolveRequestOrigin(input.url, input.origin);
  if (!requestOrigin) {
    return SW_ROUTE_STRATEGY.NETWORK_ONLY;
  }

  const isSameOrigin = requestOrigin === input.origin;

  if (isSameOrigin) {
    const isNetworkOnly = PWA_CACHE_TOKENS.NETWORK_ONLY_PREFIXES.some(
      (prefix) => matchesPrefix(input.pathname, prefix),
    );
    if (isNetworkOnly) {
      return SW_ROUTE_STRATEGY.NETWORK_ONLY;
    }

    const isCatalogApi = PWA_CACHE_TOKENS.API_NETWORK_FIRST_PATHS.some((path) =>
      matchesPrefix(input.pathname, path),
    );
    if (isCatalogApi) {
      return SW_ROUTE_STRATEGY.API_NETWORK_FIRST;
    }

    return SW_ROUTE_STRATEGY.PRECACHE_FIRST;
  }

  const knownOrigins = input.knownMediaOrigins ?? [];
  const isKnownMediaOrigin = knownOrigins.includes(requestOrigin);
  const isMediaDestination =
    typeof input.destination === "string" &&
    PWA_CACHE_TOKENS.MEDIA_DESTINATIONS.includes(input.destination);

  if (
    isKnownMediaOrigin ||
    isMediaDestination ||
    hasMediaExtension(input.pathname)
  ) {
    return SW_ROUTE_STRATEGY.MEDIA_CACHE_FIRST_RANGE;
  }

  return SW_ROUTE_STRATEGY.NETWORK_ONLY;
}

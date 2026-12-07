const RANGE_HEADER_TOKENS = {
  BYTES_PREFIX: "bytes=",
  RANGE_UNIT: "bytes",
  HEADER_ACCEPT_RANGES: "Accept-Ranges",
  HEADER_CONTENT_RANGE: "Content-Range",
  HEADER_CONTENT_LENGTH: "Content-Length",
  HEADER_CONTENT_TYPE: "Content-Type",
  DEFAULT_CONTENT_TYPE: "application/octet-stream",
  STATUS_OK: 200,
  STATUS_PARTIAL_CONTENT: 206,
  STATUS_RANGE_NOT_SATISFIABLE: 416,
  STATUS_TEXT_OK: "OK",
  STATUS_TEXT_PARTIAL_CONTENT: "Partial Content",
  STATUS_TEXT_RANGE_NOT_SATISFIABLE: "Range Not Satisfiable",
} as const;

export type ParsedByteRange =
  | { readonly kind: "NONE" }
  | { readonly kind: "UNSATISFIABLE" }
  | { readonly kind: "VALID"; readonly start: number; readonly end: number };

const SINGLE_BYTE_RANGE_PATTERN = /^bytes=(\d*)-(\d*)$/i;

/**
 * Parses an HTTP Range header (RFC 7233 single byte-range) against a known total byte length.
 */
export function parseByteRangeHeader(
  rangeHeader: string | null | undefined,
  totalSize: number,
): ParsedByteRange {
  if (!rangeHeader || !rangeHeader.trim()) {
    return { kind: "NONE" };
  }
  if (!Number.isFinite(totalSize) || totalSize <= 0) {
    return { kind: "UNSATISFIABLE" };
  }

  const trimmed = rangeHeader.trim();
  const match = SINGLE_BYTE_RANGE_PATTERN.exec(trimmed);
  if (!match) {
    return { kind: "UNSATISFIABLE" };
  }

  const startRaw = match[1];
  const endRaw = match[2];

  if (!startRaw && !endRaw) {
    return { kind: "UNSATISFIABLE" };
  }

  if (!startRaw && endRaw) {
    // Suffix byte-range: bytes=-N (last N bytes)
    const suffixLength = Number.parseInt(endRaw, 10);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) {
      return { kind: "UNSATISFIABLE" };
    }
    const start = Math.max(0, totalSize - suffixLength);
    const end = totalSize - 1;
    return { kind: "VALID", start, end };
  }

  const start = Number.parseInt(startRaw, 10);
  if (!Number.isFinite(start) || start < 0 || start >= totalSize) {
    return { kind: "UNSATISFIABLE" };
  }

  if (!endRaw) {
    return { kind: "VALID", start, end: totalSize - 1 };
  }

  const requestedEnd = Number.parseInt(endRaw, 10);
  if (!Number.isFinite(requestedEnd) || requestedEnd < start) {
    return { kind: "UNSATISFIABLE" };
  }

  const end = Math.min(requestedEnd, totalSize - 1);
  return { kind: "VALID", start, end };
}

/**
 * Slices a cached 200 OK media Response into an HTTP 206 Partial Content (or 416/200)
 * response so iOS Safari and mobile browsers can probe and stream cached MP4/MP3 offline.
 */
export async function buildPartialContentResponse(
  cachedResponse: Response,
  rangeHeader: string | null | undefined,
): Promise<Response> {
  const blob = await cachedResponse.blob();
  const totalSize = blob.size;
  const parsed = parseByteRangeHeader(rangeHeader, totalSize);

  const contentType =
    cachedResponse.headers.get(RANGE_HEADER_TOKENS.HEADER_CONTENT_TYPE) ||
    blob.type ||
    RANGE_HEADER_TOKENS.DEFAULT_CONTENT_TYPE;

  if (parsed.kind === "NONE") {
    const headers = new Headers(cachedResponse.headers);
    headers.set(
      RANGE_HEADER_TOKENS.HEADER_ACCEPT_RANGES,
      RANGE_HEADER_TOKENS.RANGE_UNIT,
    );
    headers.set(RANGE_HEADER_TOKENS.HEADER_CONTENT_TYPE, contentType);
    headers.set(RANGE_HEADER_TOKENS.HEADER_CONTENT_LENGTH, String(totalSize));
    return new Response(blob, {
      status: RANGE_HEADER_TOKENS.STATUS_OK,
      statusText: RANGE_HEADER_TOKENS.STATUS_TEXT_OK,
      headers,
    });
  }

  if (parsed.kind === "UNSATISFIABLE") {
    return new Response(null, {
      status: RANGE_HEADER_TOKENS.STATUS_RANGE_NOT_SATISFIABLE,
      statusText: RANGE_HEADER_TOKENS.STATUS_TEXT_RANGE_NOT_SATISFIABLE,
      headers: {
        [RANGE_HEADER_TOKENS.HEADER_CONTENT_RANGE]: `${RANGE_HEADER_TOKENS.RANGE_UNIT} */${totalSize}`,
        [RANGE_HEADER_TOKENS.HEADER_ACCEPT_RANGES]:
          RANGE_HEADER_TOKENS.RANGE_UNIT,
      },
    });
  }

  const slicedBlob = blob.slice(parsed.start, parsed.end + 1, contentType);
  const contentLength = parsed.end - parsed.start + 1;
  const headers = new Headers();
  headers.set(RANGE_HEADER_TOKENS.HEADER_CONTENT_TYPE, contentType);
  headers.set(
    RANGE_HEADER_TOKENS.HEADER_CONTENT_RANGE,
    `${RANGE_HEADER_TOKENS.RANGE_UNIT} ${parsed.start}-${parsed.end}/${totalSize}`,
  );
  headers.set(RANGE_HEADER_TOKENS.HEADER_CONTENT_LENGTH, String(contentLength));
  headers.set(
    RANGE_HEADER_TOKENS.HEADER_ACCEPT_RANGES,
    RANGE_HEADER_TOKENS.RANGE_UNIT,
  );

  return new Response(slicedBlob, {
    status: RANGE_HEADER_TOKENS.STATUS_PARTIAL_CONTENT,
    statusText: RANGE_HEADER_TOKENS.STATUS_TEXT_PARTIAL_CONTENT,
    headers,
  });
}

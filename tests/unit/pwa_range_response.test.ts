import { describe, expect, it } from "vitest";
import {
  buildPartialContentResponse,
  parseByteRangeHeader,
} from "../../src/pwa/range-response";

describe("PWA RFC 7233 byte-range parsing & 206 response builder", () => {
  it("parses explicit start-end, open-ended, suffix, unsatisfiable, and absent Range headers", () => {
    expect(parseByteRangeHeader("bytes=0-1", 1000)).toEqual({
      kind: "VALID",
      start: 0,
      end: 1,
    });
    expect(parseByteRangeHeader("bytes=500-", 1000)).toEqual({
      kind: "VALID",
      start: 500,
      end: 999,
    });
    expect(parseByteRangeHeader("bytes=-100", 1000)).toEqual({
      kind: "VALID",
      start: 900,
      end: 999,
    });
    expect(parseByteRangeHeader("bytes=0-2000", 1000)).toEqual({
      kind: "VALID",
      start: 0,
      end: 999,
    });
    expect(parseByteRangeHeader("bytes=2000-2500", 1000)).toEqual({
      kind: "UNSATISFIABLE",
    });
    expect(parseByteRangeHeader("bytes=500-200", 1000)).toEqual({
      kind: "UNSATISFIABLE",
    });
    expect(parseByteRangeHeader(null, 1000)).toEqual({ kind: "NONE" });
    expect(parseByteRangeHeader("", 1000)).toEqual({ kind: "NONE" });
  });

  it("slices cached media blobs into 206 Partial Content, 416 Range Not Satisfiable, and 200 OK responses", async () => {
    const payload = new Uint8Array(1000);
    for (let i = 0; i < payload.length; i += 1) {
      payload[i] = i % 256;
    }
    const makeCachedResponse = (): Response =>
      new Response(new Blob([payload], { type: "video/mp4" }), {
        status: 200,
        headers: { "Content-Type": "video/mp4" },
      });

    const probe = await buildPartialContentResponse(
      makeCachedResponse(),
      "bytes=0-1",
    );
    expect(probe.status).toBe(206);
    expect(probe.headers.get("Content-Range")).toBe("bytes 0-1/1000");
    expect(probe.headers.get("Content-Length")).toBe("2");
    expect(probe.headers.get("Accept-Ranges")).toBe("bytes");
    expect(probe.headers.get("Content-Type")).toBe("video/mp4");
    const probeBytes = new Uint8Array(await probe.arrayBuffer());
    expect(Array.from(probeBytes)).toEqual([0, 1]);

    const openEnded = await buildPartialContentResponse(
      makeCachedResponse(),
      "bytes=500-",
    );
    expect(openEnded.status).toBe(206);
    expect(openEnded.headers.get("Content-Range")).toBe("bytes 500-999/1000");
    expect(openEnded.headers.get("Content-Length")).toBe("500");
    expect(openEnded.headers.get("Accept-Ranges")).toBe("bytes");
    const openEndedBytes = new Uint8Array(await openEnded.arrayBuffer());
    expect(openEndedBytes.length).toBe(500);
    expect(openEndedBytes[0]).toBe(500 % 256);

    const outOfBounds = await buildPartialContentResponse(
      makeCachedResponse(),
      "bytes=2000-2500",
    );
    expect(outOfBounds.status).toBe(416);
    expect(outOfBounds.headers.get("Content-Range")).toBe("bytes */1000");
    expect(outOfBounds.headers.get("Accept-Ranges")).toBe("bytes");

    const full = await buildPartialContentResponse(makeCachedResponse(), null);
    expect(full.status).toBe(200);
    expect(full.headers.get("Accept-Ranges")).toBe("bytes");
    const fullBytes = new Uint8Array(await full.arrayBuffer());
    expect(fullBytes.length).toBe(1000);
  });
});

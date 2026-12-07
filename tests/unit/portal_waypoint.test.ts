import { describe, it, expect, vi } from "vitest";
import {
  INTERACTION_ANIMATION_TOKENS,
  PORTAL_ANIMATION_TOKENS,
  PORTAL_DIMENSIONS,
} from "../../src/experience/constants";
import {
  createInteractiveFeedbackComponentDefinition,
  type InteractiveFeedbackComponentInstance,
} from "../../src/experience/components/interactive-feedback";
import {
  createPortalComponentDefinition,
  createPortalEntity,
  createPortalVignetteDataUrl,
  PORTAL_ACTIVATED_EVENT,
  type PortalActivatedEventDetail,
  type PortalComponentInstance,
} from "../../src/experience/components/portal-waypoint";
import { RoomId } from "../../src/experience/types";

function createMockPortalInstance(
  el: HTMLElement,
  data: { id: string; targetRoomId: string; title: string },
): PortalComponentInstance {
  const def = createPortalComponentDefinition();
  const instance: PortalComponentInstance = {
    el,
    data,
    init: function (this: PortalComponentInstance) {
      def.init.call(this);
    },
    trigger: function (this: PortalComponentInstance) {
      def.trigger.call(this);
    },
    remove: function (this: PortalComponentInstance) {
      def.remove.call(this);
    },
  };
  return instance;
}

describe("PortalWaypoint Component", () => {
  it("createPortalEntity constructs correct 3D entity tree and attributes", () => {
    const portalConfig = {
      id: "portal-test",
      targetRoomId: RoomId.WIXARIKA,
      title: "Cultura Wixárika",
      position: { x: 0, y: 1.6, z: 3.2 },
      rotation: { x: 0, y: 180, z: 0 },
      accentColor: "#D99B26",
    };

    const portalEl = createPortalEntity(portalConfig);
    expect(portalEl.getAttribute("id")).toBe("portal-test");
    expect(portalEl.getAttribute("position")).toBe("0 1.6 3.2");
    expect(portalEl.getAttribute("rotation")).toBe("0 180 0");
    expect(portalEl.getAttribute("class")).toMatch(/clickable/);
    expect(portalEl.getAttribute("cv-portal")).toMatch(
      /targetRoomId:\s*WIXARIKA/,
    );
    expect(portalEl.querySelector("a-box")?.getAttribute("color")).toBe(
      "#D99B26",
    );
    const labelPlane = portalEl.querySelector("[cv-canvas-text]");
    expect(labelPlane).not.toBeNull();
    expect(labelPlane?.getAttribute("value")).toBe("Cultura Wixárika");
    expect(labelPlane?.getAttribute("width")).toBe("1.8");
    expect(labelPlane?.getAttribute("height")).toBe("0.42");
    expect(labelPlane?.getAttribute("cv-canvas-text")).toContain("fontSizePx: 62");
    expect(labelPlane?.getAttribute("cv-canvas-text")).toContain("canvasWidth: 1024");
    expect(labelPlane?.getAttribute("cv-canvas-text")).toContain("canvasHeight: 240");
    expect(labelPlane?.getAttribute("position")).toBe("0 1.38 0.1");
    expect(portalEl.querySelector(".cv-portal-label-plate")).not.toBeNull();
    expect(portalEl.querySelector("a-text")).toBeNull();

    const glowRing = portalEl.querySelector(".cv-portal-glow-ring");
    expect(glowRing).not.toBeNull();
    expect(glowRing?.getAttribute("material")).not.toContain("wireframe: true");
    expect(glowRing?.getAttribute("animation__portal_pulse")).toContain(
      `dur: ${PORTAL_ANIMATION_TOKENS.AMBIENT_PULSE_MS}`,
    );
    expect(Number(glowRing?.getAttribute("height"))).toBeCloseTo(2.34, 5);
    expect(glowRing?.getAttribute("position")).toBe("0 -0.23 0.015");

    const aperture = portalEl.querySelector("a-plane.clickable");
    expect(aperture).not.toBeNull();
    expect(aperture?.hasAttribute("cv-interactive-feedback")).toBe(true);
    expect((PORTAL_DIMENSIONS as Record<string, number>).APERTURE_HEIGHT_M).toBeCloseTo(2.46, 5);
    expect((PORTAL_DIMENSIONS as Record<string, number>).APERTURE_CENTER_Y).toBeCloseTo(-0.23, 5);
    expect(Number(aperture?.getAttribute("height"))).toBeCloseTo(2.46, 5);
    expect(aperture?.getAttribute("position")).toBe("0 -0.23 0.01");
    expect(portalEl.querySelector(".cv-portal-threshold")).not.toBeNull();
    expect(portalEl.querySelector(".cv-portal-frieze")).not.toBeNull();
    expect(portalEl.querySelectorAll(".cv-portal-depth-ring")).toHaveLength(0);
  });

  it("renders idle interactivity cues (luminous inner border, pulsing beacon) without an 'Entrar' button", () => {
    const portalEl = createPortalEntity({
      id: "portal-idle-cues",
      targetRoomId: RoomId.WIXARIKA,
      title: "Wixárika",
      position: { x: 0, y: 1.6, z: -3.2 },
      rotation: { x: 0, y: 0, z: 0 },
      accentColor: "#D99B26",
    });

    expect(portalEl.querySelector("[cv-canvas-text]")?.getAttribute("value")).toBe(
      "Wixárika",
    );

    expect(portalEl.querySelector(".cv-portal-cta-pill")).toBeNull();

    const innerBorder = portalEl.querySelector(".cv-portal-inner-border");
    expect(innerBorder).not.toBeNull();

    const pulseChevron = portalEl.querySelector(".cv-portal-pulse-chevron");
    expect(pulseChevron).not.toBeNull();
    expect(
      pulseChevron?.getAttribute("animation__portal_chevron"),
    ).toContain("loop: true");
  });

  it("mounts translucent blended cover image and vignette when coverImageUrl is provided and omits when absent", () => {
    const withCover = createPortalEntity({
      id: "portal-with-cover",
      targetRoomId: RoomId.WIXARIKA,
      title: "Wixárika",
      position: { x: 0, y: 1.6, z: -3.2 },
      rotation: { x: 0, y: 0, z: 0 },
      accentColor: "#D99B26",
      coverImageUrl: "https://cdn.example.com/portals/wixarika.webp",
    } as Parameters<typeof createPortalEntity>[0] & { coverImageUrl: string });

    const coverImg = withCover.querySelector(".cv-portal-cover-image");
    expect(coverImg).not.toBeNull();
    expect(coverImg?.getAttribute("src")).toBe(
      "https://cdn.example.com/portals/wixarika.webp",
    );
    expect(coverImg?.getAttribute("width")).toBe("1.2");
    expect(coverImg?.getAttribute("height")).toBe("2.46");
    expect(coverImg?.getAttribute("color")).toBe("#ffffff");
    expect(coverImg?.getAttribute("material")).toContain("color: #ffffff");
    expect(coverImg?.getAttribute("material")).toContain("opacity: 0.48");
    expect(withCover.querySelector(".cv-portal-cover-vignette")).not.toBeNull();

    const withoutCover = createPortalEntity({
      id: "portal-without-cover",
      targetRoomId: RoomId.ODAM,
      title: "O'dam",
      position: { x: 0, y: 1.6, z: -3.2 },
      rotation: { x: 0, y: 0, z: 0 },
      accentColor: "#B83A2C",
    });
    expect(withoutCover.querySelector(".cv-portal-cover-image")).toBeNull();
    expect(withoutCover.querySelector(".cv-portal-cover-vignette")).toBeNull();
  });

  it("configures non-occluding aperture hover feedback (zero Z-lift, unit scale) and strict Z-depth ordering", () => {
    const portalEl = createPortalEntity({
      id: "portal-z-order",
      targetRoomId: RoomId.WIXARIKA,
      title: "Wixárika",
      position: { x: 0, y: 1.6, z: -3.2 },
      rotation: { x: 0, y: 0, z: 0 },
      accentColor: "#D99B26",
      coverImageUrl: "https://cdn.example.com/portals/wixarika.webp",
    });

    const dims = PORTAL_DIMENSIONS as Record<string, number>;
    expect(dims.APERTURE_Z_M).toBe(0.01);
    expect(dims.COVER_Z_M).toBe(0.012);
    expect(dims.VIGNETTE_Z_M).toBe(0.014);
    expect(dims.GLOW_RING_Z_M).toBe(0.015);
    expect(dims.INNER_BORDER_Z_M).toBe(0.024);
    expect(dims.PULSE_CHEVRON_Z_M).toBe(0.026);
    expect(dims.APERTURE_HOVER_SCALE).toBe(1);
    expect(dims.APERTURE_HOVER_Z_LIFT_M).toBe(0);

    const aperture = portalEl.querySelector("a-plane.clickable");
    expect(aperture?.getAttribute("cv-interactive-feedback")).toBe(
      "hoverScale: 1; hoverZLift: 0",
    );

    const parseZ = (selector: string) => {
      const pos = portalEl.querySelector(selector)?.getAttribute("position") ?? "";
      return Number(pos.trim().split(/\s+/)[2]);
    };

    const apertureZ = parseZ("a-plane.clickable");
    const coverZ = parseZ(".cv-portal-cover-image");
    const vignetteZ = parseZ(".cv-portal-cover-vignette");
    const glowZ = parseZ(".cv-portal-glow-ring");
    const innerBorderZ = parseZ(".cv-portal-inner-border a-plane");
    const chevronZ = parseZ(".cv-portal-pulse-chevron");

    expect(apertureZ).toBeLessThan(coverZ);
    expect(coverZ).toBeLessThan(vignetteZ);
    expect(vignetteZ).toBeLessThan(glowZ);
    expect(glowZ).toBeLessThan(innerBorderZ);
    expect(innerBorderZ).toBeLessThan(chevronZ);
  });

  it("keeps portal aperture behind cover image across cv-interactive-feedback mouseenter and mouseleave", () => {
    const portalEl = createPortalEntity({
      id: "portal-hover-seam",
      targetRoomId: RoomId.WIXARIKA,
      title: "Wixárika",
      position: { x: 0, y: 1.6, z: -3.2 },
      rotation: { x: 0, y: 0, z: 0 },
      accentColor: "#D99B26",
      coverImageUrl: "https://cdn.example.com/portals/wixarika.webp",
    });

    const aperture = portalEl.querySelector("a-plane.clickable") as HTMLElement;
    const coverImg = portalEl.querySelector(".cv-portal-cover-image") as HTMLElement;
    expect(aperture).not.toBeNull();
    expect(coverImg).not.toBeNull();

    const feedbackAttr = aperture.getAttribute("cv-interactive-feedback") ?? "";
    const parsedConfig = Object.fromEntries(
      feedbackAttr
        .split(";")
        .map((entry) => entry.trim())
        .filter(Boolean)
        .map((entry) => {
          const [key, val] = entry.split(":").map((part) => part.trim());
          return [key, Number(val)];
        }),
    );

    const prevAframe = (globalThis as unknown as { AFRAME?: unknown }).AFRAME;
    (globalThis as unknown as { AFRAME?: unknown }).AFRAME = { components: {} };
    try {
      const def = createInteractiveFeedbackComponentDefinition();
      const instance = Object.create(def) as InteractiveFeedbackComponentInstance;
      instance.el = aperture;
      instance.data = {
        hoverScale: parsedConfig.hoverScale ?? PORTAL_DIMENSIONS.APERTURE_HOVER_SCALE,
        hoverZLift: parsedConfig.hoverZLift ?? PORTAL_DIMENSIONS.APERTURE_HOVER_Z_LIFT_M,
        pressScale: INTERACTION_ANIMATION_TOKENS.PRESS_SCALE,
      };
      instance.init();

      aperture.dispatchEvent(new Event("mouseenter"));
      const hoverPosAttr = aperture.getAttribute("animation__fb_hover_pos") ?? "";
      const hoverScaleAttr = aperture.getAttribute("animation__fb_hover_scale") ?? "";
      const targetPosMatch = hoverPosAttr.match(/to:\s*([^\s;]+)\s+([^\s;]+)\s+([^\s;]+)/);
      expect(targetPosMatch).not.toBeNull();
      const hoverZ = Number(targetPosMatch![3]);
      const coverZ = Number((coverImg.getAttribute("position") ?? "").trim().split(/\s+/)[2]);

      expect(hoverZ).toBe(PORTAL_DIMENSIONS.APERTURE_Z_M);
      expect(hoverZ).toBeLessThan(coverZ);
      expect(hoverScaleAttr).toContain("to: 1 1 1");

      aperture.dispatchEvent(new Event("mouseleave"));
      expect(aperture.getAttribute("animation__fb_hover_pos")).toContain(
        `to: 0 ${PORTAL_DIMENSIONS.APERTURE_CENTER_Y} ${PORTAL_DIMENSIONS.APERTURE_Z_M}`,
      );
      expect(aperture.getAttribute("animation__fb_hover_scale")).toContain("to: 1 1 1");

      instance.remove();
    } finally {
      if (prevAframe === undefined) {
        delete (globalThis as unknown as { AFRAME?: unknown }).AFRAME;
      } else {
        (globalThis as unknown as { AFRAME?: unknown }).AFRAME = prevAframe;
      }
    }
  });

  it("generates a soft rectangular border vignette (transparent center, faded edges, no oval radial gradient)", () => {
    const radialSpy = vi.fn();
    let capturedImageData: { data: Uint8ClampedArray; width: number; height: number } | null =
      null;
    const putImageDataSpy = vi.fn((imgData) => {
      capturedImageData = imgData;
    });

    const dataUrl = createPortalVignetteDataUrl({
      createCanvas: (width: number, height: number) =>
        ({
          width,
          height,
          getContext: () => ({
            createRadialGradient: radialSpy,
            createImageData: (w: number, h: number) => ({
              width: w,
              height: h,
              data: new Uint8ClampedArray(w * h * 4),
            }),
            putImageData: putImageDataSpy,
          }),
          toDataURL: () => "data:image/png;base64,RECT",
        }) as unknown as HTMLCanvasElement,
    });

    expect(dataUrl).toBe("data:image/png;base64,RECT");
    expect(radialSpy).not.toHaveBeenCalled();
    expect(putImageDataSpy).toHaveBeenCalledTimes(1);
    expect(capturedImageData).not.toBeNull();

    const { data, width, height } = capturedImageData!;
    const alphaAt = (x: number, y: number) => data[(y * width + x) * 4 + 3];
    // Center stays fully transparent; rectangular edges fade softly without opaque block
    expect(alphaAt(Math.floor(width / 2), Math.floor(height / 2))).toBe(0);
    expect(alphaAt(Math.floor(width * 0.3), Math.floor(height * 0.25))).toBe(0);
    expect(alphaAt(0, Math.floor(height / 2))).toBeGreaterThan(150);
    expect(alphaAt(0, Math.floor(height / 2))).toBeLessThan(230);
    expect(alphaAt(Math.floor(width / 2), 0)).toBeGreaterThan(150);
    expect(alphaAt(Math.floor(width / 2), height - 1)).toBeGreaterThan(150);
  });

  it("triggers cv-portal-activated event on click", () => {
    const el = document.createElement("a-entity");
    let dispatchedEvent: CustomEvent<PortalActivatedEventDetail> | null = null;

    el.addEventListener(PORTAL_ACTIVATED_EVENT, ((
      evt: CustomEvent<PortalActivatedEventDetail>,
    ) => {
      dispatchedEvent = evt;
    }) as EventListener);

    const instance = createMockPortalInstance(el, {
      id: "portal-lobby-to-wixarika",
      targetRoomId: RoomId.WIXARIKA,
      title: "Cultura Wixárika",
    });

    instance.init();

    // Trigger synthetic click and verify propagation is stopped
    const clickEvent = new Event("click", { bubbles: true, cancelable: true });
    let propagatedToParent = false;
    const parent = document.createElement("a-entity");
    parent.appendChild(el);
    parent.addEventListener("click", () => {
      propagatedToParent = true;
    });
    el.dispatchEvent(clickEvent);
    expect(propagatedToParent).toBe(false);

    expect(dispatchedEvent).not.toBeNull();
    expect(
      (dispatchedEvent as unknown as { detail: PortalActivatedEventDetail })
        .detail.portalId,
    ).toBe("portal-lobby-to-wixarika");
    expect(
      (dispatchedEvent as unknown as { detail: PortalActivatedEventDetail })
        .detail.targetRoomId,
    ).toBe(RoomId.WIXARIKA);
  });

  it("does not dispatch event when targetRoomId is empty", () => {
    const el = document.createElement("a-entity");
    let dispatched = false;
    el.addEventListener(PORTAL_ACTIVATED_EVENT, () => {
      dispatched = true;
    });

    const instance = createMockPortalInstance(el, {
      id: "portal-empty",
      targetRoomId: "",
      title: "",
    });

    instance.trigger();
    expect(dispatched).toBe(false);
  });

  it("omits ambient portal loop animations when built in Performance Mode", async () => {
    const { PERFORMANCE_MODE } = await import("../../src/experience/constants");
    const portalEl = createPortalEntity(
      {
        id: "portal-perf-test",
        targetRoomId: RoomId.WIXARIKA,
        title: "Cultura Wixárika",
        position: { x: 0, y: 1.6, z: 3.2 },
        rotation: { x: 0, y: 180, z: 0 },
        accentColor: "#D99B26",
      },
      undefined,
      { performanceMode: PERFORMANCE_MODE.PERFORMANCE },
    );

    const glowRing = portalEl.querySelector(".cv-portal-glow-ring");
    const pulseChevron = portalEl.querySelector(".cv-portal-pulse-chevron");
    expect(glowRing?.getAttribute("animation__portal_pulse")).toBeNull();
    expect(pulseChevron?.getAttribute("animation__portal_chevron")).toBeNull();
    expect(
      pulseChevron?.getAttribute("animation__portal_chevron_opacity"),
    ).toBeNull();
  });

  it("detaches host click listener on remove() so subsequent clicks dispatch no portal activation", () => {
    const el = document.createElement("a-entity");
    const activated = vi.fn();
    el.addEventListener(PORTAL_ACTIVATED_EVENT, activated);

    const instance = createMockPortalInstance(el, {
      id: "portal-cleanup",
      targetRoomId: RoomId.WIXARIKA,
      title: "Wixárika",
    });

    instance.init();
    el.dispatchEvent(new Event("click"));
    expect(activated).toHaveBeenCalledTimes(1);

    instance.remove();
    el.dispatchEvent(new Event("click"));
    expect(activated).toHaveBeenCalledTimes(1);
  });
});

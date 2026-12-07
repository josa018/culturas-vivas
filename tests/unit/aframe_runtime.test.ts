import { describe, it, expect, afterEach, vi } from "vitest";
import {
  isAFrameActive,
  registerAFrameComponent,
  resolveThreeRuntime,
  setElementClickable,
} from "../../src/experience/aframe-runtime";

describe("A-Frame Runtime Utilities", () => {
  afterEach(() => {
    delete (globalThis as unknown as { AFRAME?: unknown }).AFRAME;
    delete (globalThis as unknown as { THREE?: unknown }).THREE;
  });

  it("detects active A-Frame runtime via isAFrameActive()", () => {
    expect(isAFrameActive()).toBe(false);

    (globalThis as unknown as { AFRAME?: unknown }).AFRAME = {};
    expect(isAFrameActive()).toBe(true);
  });

  it("resolves THREE from AFRAME.THREE first and falls back to global THREE", () => {
    const fallbackThree = { marker: "global" };
    const aframeThree = { marker: "aframe" };

    expect(resolveThreeRuntime()).toBeUndefined();

    (globalThis as unknown as { THREE?: unknown }).THREE = fallbackThree;
    expect(resolveThreeRuntime()).toBe(fallbackThree);

    (globalThis as unknown as { AFRAME?: unknown }).AFRAME = {
      THREE: aframeThree,
    };
    expect(resolveThreeRuntime()).toBe(aframeThree);
  });

  it("registers components only when AFRAME.registerComponent is available", () => {
    expect(registerAFrameComponent("cv-test", { schema: {} })).toBe(false);

    const registerComponent = vi.fn();
    (globalThis as unknown as { AFRAME?: unknown }).AFRAME = {
      registerComponent,
    };

    const def = { schema: { flag: { type: "boolean", default: true } } };
    expect(registerAFrameComponent("cv-test", def)).toBe(true);
    expect(registerComponent).toHaveBeenCalledWith("cv-test", def);
  });

  it("toggles clickable class while preserving existing classes without duplicates", () => {
    const el = document.createElement("a-entity");
    el.setAttribute("class", "cv-btn clickable clickable");

    setElementClickable(el, false);
    expect(el.getAttribute("class")).toBe("cv-btn");

    setElementClickable(el, true);
    expect(el.getAttribute("class")).toBe("cv-btn clickable");

    setElementClickable(el, true);
    expect(el.getAttribute("class")).toBe("cv-btn clickable");
  });
});

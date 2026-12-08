import { afterEach, describe, expect, it, vi } from "vitest";
import { registerAllExperienceComponents } from "../../src/experience/register-components";
import { TutorialScreenView } from "../../src/screens/screen-tutorial";
import { ViewMode } from "../../src/navigation/types";
import { CULTURAL_ASSETS } from "../../src/screens/constants";

vi.mock("aframe", () => ({}));

describe("Production chunk component registration & tutorial illustration swap", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    delete (globalThis as unknown as { AFRAME?: unknown }).AFRAME;
  });

  it("registers all 17 custom A-Frame components and shaders when invoked after AFRAME becomes available", () => {
    const components: Record<string, unknown> = {};
    const shaders: Record<string, unknown> = {};
    const registerComponent = vi.fn((name: string, def: unknown) => {
      components[name] = def;
    });
    const registerShader = vi.fn((name: string, def: unknown) => {
      shaders[name] = def;
    });

    (globalThis as unknown as { AFRAME: unknown }).AFRAME = {
      components,
      shaders,
      registerComponent,
      registerShader,
    };

    registerAllExperienceComponents();

    const expectedComponents = [
      "cv-procedural-surface",
      "cv-camera-curtain",
      "cv-canvas-text",
      "cv-gaze-reticle",
      "cv-glb-model",
      "cv-inspectable",
      "cv-interactive-feedback",
      "cv-media-stand",
      "cv-portal",
      "cv-renderer-quality",
      "cv-room-environment",
      "cv-spatial-audio-listener",
      "cv-stereo-media",
      "cv-touch-raycaster",
      "cv-vr-hologram-hud",
      "cv-vr-menu-pedestal",
      "cv-vr-tap-trigger",
    ];
    for (const name of expectedComponents) {
      expect(components[name], `missing A-Frame component: ${name}`).toBeDefined();
    }
    expect(shaders.lambert).toBeDefined();

    // Calling again is idempotent (no duplicate registration throws)
    const countBefore = registerComponent.mock.calls.length;
    registerAllExperienceComponents();
    expect(registerComponent.mock.calls.length).toBe(countBefore);
  });

  it("hides stale VR illustration bitmap until touch illustration finishes loading", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);

    const tutorial = new TutorialScreenView(vi.fn());
    tutorial.mount(host);
    const img = host.querySelector<HTMLImageElement>(".cv-guide-illustration__img")!;
    expect(img.getAttribute("src")).toBe(CULTURAL_ASSETS.TUTORIAL_VR_ICON);

    tutorial.setViewMode(ViewMode.TOUCH_2D);
    expect(img.getAttribute("src")).toBe(CULTURAL_ASSETS.TUTORIAL_TOUCH_ICON);
    expect(img.style.visibility).toBe("hidden");

    img.onload?.(new Event("load"));
    expect(img.style.visibility).toBe("");

    tutorial.unmount();
  });
});

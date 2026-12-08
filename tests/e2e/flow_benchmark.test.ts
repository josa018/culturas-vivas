import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { AppRouter } from "../../src/app";
import {
  PORTAL_ACTIVATED_EVENT,
  type PortalActivatedEventDetail,
} from "../../src/experience/components/portal-waypoint";
import { InspectionState } from "../../src/experience/constants";
import { ExhibitRoomBuilder } from "../../src/experience/room-builder";
import { RoomId } from "../../src/experience/types";
import {
  getSharedInspectionController,
  setSharedInspectionController,
} from "../../src/experience/components/inspectable";
import { ScreenId } from "../../src/navigation/types";

const MAX_ALLOWED_DURATION_MS = 15000;

type MockSceneElement = HTMLElement & {
  isPlaying: boolean;
  play: () => void;
  pause: () => void;
  enterVR?: () => Promise<void>;
  exitVR?: () => Promise<void>;
  is?: (state: string) => boolean;
};

function createDeterministicApiFetch(): typeof fetch {
  return vi.fn(async (input: RequestInfo | URL): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes("/api/session/start")) {
      return new Response(
        JSON.stringify({ sessionId: "3f2b8c1e-5a4d-4e7b-9c12-8d6f0a1b2c3d" }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("/api/session/ping") || url.includes("/api/session/access")) {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/api/survey/submit")) {
      return new Response(JSON.stringify({ ok: true }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/api/media")) {
      return new Response(JSON.stringify({ items: [], portalCovers: {} }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/api/audio")) {
      return new Response(
        JSON.stringify({
          roomId: RoomId.LOBBY,
          resolvedFromRoomId: RoomId.LOBBY,
          playbackMode: "SEQUENTIAL",
          tracks: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as unknown as typeof fetch;
}

describe("Full Flow Traversal Benchmark (DoD < 15s)", () => {
  let rootElement: HTMLElement;
  let mockScene: MockSceneElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.clear();
    }
    vi.stubGlobal("fetch", createDeterministicApiFetch());

    mockScene = document.createElement("a-scene") as MockSceneElement;
    mockScene.isPlaying = false;
    mockScene.play = () => {
      mockScene.isPlaying = true;
    };
    mockScene.pause = () => {
      mockScene.isPlaying = false;
    };
    mockScene.enterVR = async () => {};
    mockScene.exitVR = async () => {};
    mockScene.is = (state: string) => state === "vr-mode";

    rootElement = document.createElement("div");
    rootElement.id = "app";

    document.body.appendChild(mockScene);
    document.body.appendChild(rootElement);
  });

  afterEach(() => {
    ExhibitRoomBuilder.mountRoom(mockScene, RoomId.LOBBY);
    setSharedInspectionController(null);
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.clear();
    }
    document.body.innerHTML = "";
  });

  it("traverses all screens, room transitions, exhibit inspection, and destroy teardown within performance bounds", () => {
    const router = new AppRouter(rootElement);
    const startTime = Date.now();

    // Screen 1: Splash Screen
    const splashEl = rootElement.querySelector(
      '[data-screen-id="SPLASH"]',
    ) as HTMLElement;
    expect(splashEl).toBeTruthy();
    expect(splashEl.classList.contains("cv-screen--active")).toBe(true);

    const enterBtn = splashEl.querySelector(
      '[data-action="enter"]',
    ) as HTMLElement;
    expect(enterBtn).toBeTruthy();
    enterBtn.click();

    // Screen 2: Welcome Screen
    const welcomeEl = rootElement.querySelector(
      '[data-screen-id="WELCOME"]',
    ) as HTMLElement;
    expect(welcomeEl).toBeTruthy();
    expect(welcomeEl.classList.contains("cv-screen--active")).toBe(true);
    const vrBtn = welcomeEl.querySelector('[data-action="vr"]') as HTMLElement;
    expect(vrBtn).toBeTruthy();
    vrBtn.click();

    // Screen 3: Tutorial Screen
    const tutorialEl = rootElement.querySelector(
      '[data-screen-id="TUTORIAL"]',
    ) as HTMLElement;
    expect(tutorialEl).toBeTruthy();
    expect(tutorialEl.classList.contains("cv-screen--active")).toBe(true);
    const startBtn = tutorialEl.querySelector(
      '[data-action="confirm-insertion"]',
    ) as HTMLElement;
    expect(startBtn).toBeTruthy();
    startBtn.click();

    // Screen 4: 3D Experience (WebXR Scene active)
    const experienceEl = rootElement.querySelector(
      '[data-screen-id="EXPERIENCE_3D"]',
    ) as HTMLElement;
    expect(experienceEl).toBeTruthy();
    expect(experienceEl.classList.contains("cv-screen--active")).toBe(true);
    expect(mockScene.isPlaying).toBe(true);
    expect(mockScene.style.display).toBe("block");

    const roomGroupVR = mockScene.querySelector(
      "#cv-prototype-room-group",
    ) as HTMLElement;
    expect(roomGroupVR).toBeTruthy();
    expect(roomGroupVR.getAttribute("data-room-id")).toBe(RoomId.LOBBY);
    expect(roomGroupVR.querySelectorAll(".cv-portal").length).toBe(4);
    expect(roomGroupVR.querySelectorAll(".cv-stand-slot").length).toBe(2);

    // Multi-room traversal: LOBBY -> WIXARIKA -> Exhibit Inspection -> LOBBY
    mockScene.dispatchEvent(
      new CustomEvent<PortalActivatedEventDetail>(PORTAL_ACTIVATED_EVENT, {
        detail: {
          portalId: "portal-lobby-to-wixarika",
          targetRoomId: RoomId.WIXARIKA,
        },
        bubbles: true,
      }),
    );
    const wixarikaGroup = mockScene.querySelector(
      "#cv-prototype-room-group",
    ) as HTMLElement;
    expect(wixarikaGroup).toBeTruthy();
    expect(wixarikaGroup.getAttribute("data-room-id")).toBe(RoomId.WIXARIKA);

    const inspectionController = getSharedInspectionController();
    const firstExhibit = inspectionController.getAllExhibits()[0];
    expect(firstExhibit).toBeTruthy();
    expect(inspectionController.focus(firstExhibit!.id)).toBe(true);
    expect(inspectionController.getState()).toBe(InspectionState.FOCUSING);
    inspectionController.completeFocus();
    expect(inspectionController.getState()).toBe(InspectionState.INSPECTING);
    inspectionController.return();
    inspectionController.completeReturn();
    expect(inspectionController.getState()).toBe(InspectionState.IDLE);

    mockScene.dispatchEvent(
      new CustomEvent<PortalActivatedEventDetail>(PORTAL_ACTIVATED_EVENT, {
        detail: {
          portalId: "portal-wixarika-to-lobby",
          targetRoomId: RoomId.LOBBY,
        },
        bubbles: true,
      }),
    );
    const returnedLobbyGroup = mockScene.querySelector(
      "#cv-prototype-room-group",
    ) as HTMLElement;
    expect(returnedLobbyGroup.getAttribute("data-room-id")).toBe(RoomId.LOBBY);

    const exitHudBtn = experienceEl.querySelector(
      '[data-action="request-exit"]',
    ) as HTMLElement;
    expect(exitHudBtn).toBeTruthy();
    exitHudBtn.click();

    // Screen 5: Exit Modal Overlay
    const exitModalEl = rootElement.querySelector(
      '[data-screen-id="EXIT_MODAL"]',
    ) as HTMLElement;
    expect(exitModalEl).toBeTruthy();
    expect(exitModalEl.classList.contains("cv-screen--active")).toBe(true);
    const finishBtn = exitModalEl.querySelector(
      '[data-action="confirm-exit"]',
    ) as HTMLElement;
    expect(finishBtn).toBeTruthy();
    finishBtn.click();

    // Screen 6: Survey Screen
    const surveyEl = rootElement.querySelector(
      '[data-screen-id="SURVEY"]',
    ) as HTMLElement;
    expect(surveyEl).toBeTruthy();
    expect(surveyEl.classList.contains("cv-screen--active")).toBe(true);
    expect(mockScene.style.display).toBe("none");

    const submitSurveyBtn = surveyEl.querySelector(
      '[data-action="submit-survey"]',
    ) as HTMLElement;
    expect(submitSurveyBtn).toBeTruthy();
    submitSurveyBtn.click();

    const finishSurveyBtn = surveyEl.querySelector(
      '[data-action="survey-finish"]',
    ) as HTMLElement;
    expect(finishSurveyBtn).toBeTruthy();
    finishSurveyBtn.click();

    // Returned to Welcome Screen
    expect(welcomeEl.classList.contains("cv-screen--active")).toBe(true);

    // Traversal 2: 2D Mode Path (via 2D preparation tutorial)
    const touch2dBtn = welcomeEl.querySelector(
      '[data-action="2d"]',
    ) as HTMLElement;
    expect(touch2dBtn).toBeTruthy();
    touch2dBtn.click();
    expect(tutorialEl.classList.contains("cv-screen--active")).toBe(true);
    const start2dBtn = tutorialEl.querySelector(
      '[data-action="confirm-insertion"]',
    ) as HTMLElement;
    expect(start2dBtn).toBeTruthy();
    start2dBtn.click();
    expect(experienceEl.classList.contains("cv-screen--active")).toBe(true);
    expect(mockScene.style.display).toBe("block");
    const roomGroup2D = mockScene.querySelector(
      "#cv-prototype-room-group",
    ) as HTMLElement;
    expect(roomGroup2D).toBeTruthy();
    expect(roomGroup2D.getAttribute("data-room-id")).toBe(RoomId.LOBBY);
    expect(roomGroup2D.querySelectorAll(".cv-portal").length).toBe(4);
    expect(roomGroup2D.querySelectorAll(".cv-stand-slot").length).toBe(2);

    // Exit 2D mode to welcome for next traversal
    const exitHudBtn2 = experienceEl.querySelector(
      '[data-action="request-exit"]',
    ) as HTMLElement;
    expect(exitHudBtn2).toBeTruthy();
    exitHudBtn2.click();
    const finishBtn2 = exitModalEl.querySelector(
      '[data-action="confirm-exit"]',
    ) as HTMLElement;
    expect(finishBtn2).toBeTruthy();
    finishBtn2.click();
    const skipSurveyBtn = surveyEl.querySelector(
      '[data-action="skip-survey"]',
    ) as HTMLElement;
    expect(skipSurveyBtn).toBeTruthy();
    skipSurveyBtn.click();
    expect(welcomeEl.classList.contains("cv-screen--active")).toBe(true);

    // Traversal 3: Cardboard VR native exit-vr -> Exit Modal -> Switch to Touch
    const vrBtn2 = welcomeEl.querySelector('[data-action="vr"]') as HTMLElement;
    expect(vrBtn2).toBeTruthy();
    vrBtn2.click();
    const startBtn2 = tutorialEl.querySelector(
      '[data-action="confirm-insertion"]',
    ) as HTMLElement;
    expect(startBtn2).toBeTruthy();
    startBtn2.click();
    expect(experienceEl.classList.contains("cv-screen--active")).toBe(true);

    // Native exit-vr fired (e.g. Cardboard viewer X)
    mockScene.dispatchEvent(new CustomEvent("exit-vr"));
    expect(exitModalEl.classList.contains("cv-screen--active")).toBe(true);
    expect(mockScene.style.display).toBe("block");

    // Switch to touch mode from Exit Modal
    const switchTouchBtn = exitModalEl.querySelector(
      '[data-action="switch-to-touch"]',
    ) as HTMLElement;
    expect(switchTouchBtn).toBeTruthy();
    switchTouchBtn.click();
    expect(experienceEl.classList.contains("cv-screen--active")).toBe(true);
    expect(router.getStateMachine().getSession().viewMode).toBe("2d");

    const elapsedMs = Date.now() - startTime;
    expect(elapsedMs).toBeLessThan(MAX_ALLOWED_DURATION_MS);

    // Verify router.destroy() silences subsequent scene events
    const screenBeforeDestroy = router.getStateMachine().getCurrentScreen();
    expect(screenBeforeDestroy).toBe(ScreenId.EXPERIENCE_3D);
    router.destroy();
    mockScene.dispatchEvent(new CustomEvent("exit-vr"));
    expect(router.getStateMachine().getCurrentScreen()).toBe(ScreenId.EXPERIENCE_3D);
  });
});

import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { NavigationAction, ScreenId, ViewMode } from "../../src/navigation/index";
import type { DispatchPayload } from "../../src/navigation/index";
import {
  SplashScreenView,
  WelcomeScreenView,
  TutorialScreenView,
  ExperienceScreenView,
  ExitModalScreenView,
  SurveyScreenView,
  UI_CLASSES,
  UI_TEXT,
  PARTNER_LOGOS,
  SPLASH_DEVELOPERS,
  SPLASH_TIMING,
  buildDeveloperContactPresentation,
  formatSurveyRatingAriaLabel,
} from "../../src/screens/index";
import { SURVEY_CONSTANTS } from "../../src/survey/constants";
import { SurveySubmissionService } from "../../src/survey/survey-submission-service";
import { SESSION_CONSTANTS } from "../../src/session/constants";
import { ExhibitRoomBuilder } from "../../src/experience/room-builder";
import { RoomId } from "../../src/experience/types";
import { setSharedInspectionController } from "../../src/experience/components/inspectable";

type MockSceneElement = HTMLElement & {
  resize?: () => void;
  enterVR?: () => Promise<void>;
  exitVR?: () => Promise<void>;
  is?: (state: string) => boolean;
  removeState?: (state: string) => void;
  play?: () => void;
  pause?: () => void;
  renderer?: { xr: { enabled: boolean } };
};

function createMockScene(): MockSceneElement {
  const scene = document.createElement("a-scene") as MockSceneElement;
  scene.resize = vi.fn();
  scene.enterVR = vi.fn(async () => {});
  scene.exitVR = vi.fn(async () => {});
  scene.is = (state: string) => state === "vr-mode";
  scene.play = vi.fn();
  scene.pause = vi.fn();
  return scene;
}

const readCssWithImports = (entryPath: string): string => {
  const raw = fs.readFileSync(entryPath, "utf8");
  return raw.replace(
    /@import\s+["']([^"']+)["']\s*;/g,
    (_match, relPath: string) =>
      readCssWithImports(path.resolve(path.dirname(entryPath), relPath)),
  );
};

describe("Screen Views & Interactions", () => {
  let root: HTMLElement;
  let dispatched: Array<{
    action: NavigationAction;
    payload?: DispatchPayload;
  }>;
  const dispatch = (action: NavigationAction, payload?: DispatchPayload) => {
    dispatched.push({ action, payload });
  };

  beforeEach(() => {
    vi.useFakeTimers();
    dispatched = [];
    root = document.createElement("div");
    root.id = "app";
    document.body.innerHTML = "";
    document.body.appendChild(root);
  });

  afterEach(() => {
    vi.useRealTimers();
    const resetScene = document.createElement("a-scene");
    ExhibitRoomBuilder.mountRoom(resetScene, RoomId.LOBBY);
    setSharedInspectionController(null);
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("PARTNER_LOGOS and SPLASH_DEVELOPERS expose optimized WebP assets and ordered credits without legacy logos", () => {
    expect(PARTNER_LOGOS).toHaveLength(3);
    expect(PARTNER_LOGOS.map((item) => ({ src: item.src, variant: item.variant }))).toEqual([
      {
        src: "/assets/partners/cecan-nayarit-horizontal-white.webp",
        variant: "wide",
      },
      {
        src: "/assets/partners/solon-arguello-horizontal-white.webp",
        variant: "horizontal",
      },
      {
        src: "/assets/partners/ittepic-emblem.webp",
        variant: "emblem",
      },
    ]);

    for (const partner of PARTNER_LOGOS) {
      expect(partner.alt.length).toBeGreaterThan(0);
      const diskPath = path.resolve(process.cwd(), "public", partner.src.replace(/^\//, ""));
      expect(fs.existsSync(diskPath)).toBe(true);
    }

    expect(fs.existsSync(path.resolve(process.cwd(), "public/assets/logos"))).toBe(false);
    expect(UI_TEXT.SPLASH_CREDITS_LABEL).toBe("Desarrolladores");
    expect(SPLASH_DEVELOPERS.map((entry) => entry.name)).toEqual([
      "José Alfredo Camarena Martínez",
      "Rodolfo Humberto Covarrubias García",
      "Saúl Miguel González Ayala",
      "Nelly Esmeralda González Nonato",
      "Josadet Pérez Guerra",
    ]);
    expect(SPLASH_DEVELOPERS).toEqual([
      {
        id: "jose-alfredo-camarena",
        name: "José Alfredo Camarena Martínez",
        contact: {
          kind: "linkedin",
          url: "https://www.linkedin.com/in/alfredo-camarena-mtz",
        },
      },
      {
        id: "rodolfo-humberto-covarrubias",
        name: "Rodolfo Humberto Covarrubias García",
        contact: {
          kind: "email",
          address: "Humberto03covarrubias@gmail.com",
        },
      },
      {
        id: "saul-miguel-gonzalez",
        name: "Saúl Miguel González Ayala",
        contact: {
          kind: "email",
          address: "saulsmga19@gmail.com",
        },
      },
      {
        id: "nelly-esmeralda-gonzalez",
        name: "Nelly Esmeralda González Nonato",
        contact: {
          kind: "email",
          address: "nellyglezno@gmail.com",
        },
      },
      {
        id: "josadet-perez-guerra",
        name: "Josadet Pérez Guerra",
        contact: {
          kind: "email",
          address: "josadet27@gmail.com",
        },
      },
    ]);

    const linkedinPresentation = buildDeveloperContactPresentation(SPLASH_DEVELOPERS[0]);
    expect(linkedinPresentation).toEqual({
      kind: "linkedin",
      href: "https://www.linkedin.com/in/alfredo-camarena-mtz",
      ariaLabel: `José Alfredo Camarena Martínez - ${UI_TEXT.SPLASH_CONTACT_LINKEDIN_LABEL}`,
      isExternal: true,
    });

    const emailPresentation = buildDeveloperContactPresentation(SPLASH_DEVELOPERS[1]);
    expect(emailPresentation).toEqual({
      kind: "email",
      href: "mailto:Humberto03covarrubias@gmail.com",
      ariaLabel: `Rodolfo Humberto Covarrubias García - ${UI_TEXT.SPLASH_CONTACT_EMAIL_LABEL} (Humberto03covarrubias@gmail.com)`,
      isExternal: false,
    });

    expect(SPLASH_TIMING.SCENE_LOADED_TIMEOUT_MS).toBeGreaterThan(0);
    expect(SPLASH_TIMING.POST_LOAD_REVEAL_DELAY_MS).toBeGreaterThan(0);
  });

  it("SplashScreenView renders all 3 partner logos simultaneously and keeps 5 developer credits visible before and after setReady", () => {
    const splash = new SplashScreenView(dispatch);
    splash.mount(root);

    const splashEl = splash.getElement()!;
    expect(splashEl.querySelector(".cv-splash-brand-carousel")).toBeNull();

    const footer = splashEl.querySelector(`footer.${UI_CLASSES.SPLASH_FOOTER}`) as HTMLElement;
    expect(footer).toBeTruthy();

    const partnersEl = footer.querySelector(`.${UI_CLASSES.SPLASH_PARTNERS}`) as HTMLElement;
    expect(partnersEl).toBeTruthy();
    expect(partnersEl.getAttribute("aria-live")).toBeNull();

    const partnerImgs = Array.from(partnersEl.querySelectorAll("img"));
    expect(partnerImgs).toHaveLength(3);
    expect(partnerImgs.map((img) => img.getAttribute("src"))).toEqual(
      PARTNER_LOGOS.map((p) => p.src),
    );
    expect(partnerImgs[0].classList.contains(UI_CLASSES.SPLASH_PARTNER_EMBLEM)).toBe(false);
    expect(partnerImgs[1].classList.contains(UI_CLASSES.SPLASH_PARTNER_EMBLEM)).toBe(false);
    expect(partnerImgs[2].classList.contains(UI_CLASSES.SPLASH_PARTNER_EMBLEM)).toBe(true);

    const actionSlot = splashEl.querySelector(`.${UI_CLASSES.SPLASH_ACTION_SLOT}`) as HTMLElement;
    expect(actionSlot).toBeTruthy();
    expect(actionSlot.querySelector('[data-action="enter"]')).toBeTruthy();

    const creditsLabel = footer.querySelector(`.${UI_CLASSES.SPLASH_CREDITS_LABEL}`) as HTMLElement;
    expect(creditsLabel.textContent).toBe(UI_TEXT.SPLASH_CREDITS_LABEL);

    const creditItems = Array.from(
      footer.querySelectorAll(`.${UI_CLASSES.SPLASH_CREDITS_LIST} > .${UI_CLASSES.SPLASH_CREDITS_ITEM}`),
    ) as HTMLElement[];
    expect(creditItems.map((li) => li.textContent)).toEqual(
      SPLASH_DEVELOPERS.map((entry) => entry.name),
    );
    SPLASH_DEVELOPERS.forEach((entry, index) => {
      const link = creditItems[index].querySelector(`a.${UI_CLASSES.SPLASH_CREDITS_LINK}[data-developer-id="${entry.id}"]`) as HTMLAnchorElement;
      expect(link).toBeTruthy();
      const expected = buildDeveloperContactPresentation(entry);
      expect(link.getAttribute("href")).toBe(expected.href);
      expect(link.getAttribute("aria-label")).toBe(expected.ariaLabel);
      if (expected.isExternal) {
        expect(link.getAttribute("target")).toBe("_blank");
        expect(link.getAttribute("rel")).toBe("noopener noreferrer");
      } else {
        expect(link.getAttribute("target")).toBeNull();
      }
    });

    expect(splashEl.querySelector('[data-action="open-developer-contacts"]')).toBeNull();
    expect(splashEl.querySelector('[data-developer-contacts-modal]')).toBeNull();

    splash.setReady();

    expect(footer.style.display).not.toBe("none");
    for (const item of creditItems) {
      expect(item.style.display).not.toBe("none");
    }
    for (const img of partnerImgs) {
      expect(img.style.display).not.toBe("none");
    }

    splash.unmount();
  });

  it("SplashScreenView clicking developer credit links never dispatches FINISH_LOADING and renders no contact modal", () => {
    const splash = new SplashScreenView(dispatch);
    splash.mount(root);
    splash.show();
    splash.setReady();

    const splashEl = splash.getElement()!;
    expect(splashEl.querySelector('[data-action="open-developer-contacts"]')).toBeNull();
    expect(splashEl.querySelector('[data-developer-contacts-modal]')).toBeNull();

    const links = Array.from(
      splashEl.querySelectorAll(`a.${UI_CLASSES.SPLASH_CREDITS_LINK}[data-developer-id]`),
    ) as HTMLAnchorElement[];
    expect(links).toHaveLength(SPLASH_DEVELOPERS.length);

    for (const link of links) {
      link.addEventListener("click", (event) => event.preventDefault());
      link.click();
    }

    expect(dispatched).toHaveLength(0);
    splash.unmount();
  });

  it("SplashScreenView ignores clicks until ready, then dispatches FINISH_LOADING", () => {
    const splash = new SplashScreenView(dispatch);
    expect(splash.id).toBe(ScreenId.SPLASH);
    splash.mount(root);
    splash.show();

    const splashEl = splash.getElement()!;
    const enterBtn = splashEl.querySelector('[data-action="enter"]') as HTMLElement;
    expect(enterBtn.style.display).toBe("none");

    // Clicking splash before ready does not dispatch
    splashEl.click();
    expect(dispatched).toHaveLength(0);

    splash.setReady();
    expect(enterBtn.style.display).toBe("inline-block");

    // Clicking splash background, partner logos, or credits footer after ready must NOT navigate
    splashEl.click();
    (splashEl.querySelector(`.${UI_CLASSES.SPLASH_FOOTER}`) as HTMLElement).click();
    (splashEl.querySelector(`.${UI_CLASSES.SPLASH_PARTNERS} img`) as HTMLElement).click();
    expect(dispatched).toHaveLength(0);

    enterBtn.click();
    expect(dispatched).toEqual([{ action: NavigationAction.FINISH_LOADING, payload: undefined }]);

    splash.unmount();
    expect(splash.getElement()).toBeNull();
  });

  it("WelcomeScreenView dispatches SELECT_VR and SELECT_2D", () => {
    const welcome = new WelcomeScreenView(dispatch);
    expect(welcome.id).toBe(ScreenId.WELCOME);
    welcome.mount(root);
    const el = welcome.getElement()!;

    const vrImg = el.querySelector('[data-action="vr"] img') as HTMLImageElement;
    const touchImg = el.querySelector('[data-action="2d"] img') as HTMLImageElement;
    expect(vrImg?.alt).toBe(UI_TEXT.WELCOME_ICON_ALT_VR);
    expect(touchImg?.alt).toBe(UI_TEXT.WELCOME_ICON_ALT_TOUCH);

    (el.querySelector('[data-action="vr"]') as HTMLElement).click();
    (el.querySelector('[data-action="2d"]') as HTMLElement).click();

    expect(dispatched.map((d) => d.action)).toEqual([
      NavigationAction.SELECT_VR,
      NavigationAction.SELECT_2D,
    ]);
  });

  it("SurveyScreenView renders centralized icon alt text and rating aria-labels from UI_TEXT", () => {
    const survey = new SurveyScreenView(dispatch);
    survey.mount(root);
    const el = survey.getElement()!;

    const ratingButtons = Array.from(
      el.querySelectorAll<HTMLButtonElement>(`.${UI_CLASSES.RATING_BUTTON}`),
    );
    expect(ratingButtons).toHaveLength(SURVEY_CONSTANTS.RATING.MAX);

    ratingButtons.forEach((btn, idx) => {
      const rating = idx + SURVEY_CONSTANTS.RATING.MIN;
      expect(btn.getAttribute("aria-label")).toBe(
        formatSurveyRatingAriaLabel(rating, SURVEY_CONSTANTS.RATING.MAX),
      );
      const img = btn.querySelector("img") as HTMLImageElement | null;
      expect(img?.alt).toBe(UI_TEXT.SURVEY_ICON_ALT_FLOWER);
    });

    survey.unmount();
  });

  it("TutorialScreenView dispatches CONFIRM_INSERTION and top-left arrow BACK_TO_WELCOME", async () => {
    const { AudioPreferencesStore } = await import("../../src/experience/audio/audio-preferences-store");
    const prefs = new AudioPreferencesStore({
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    });
    const unlockAudio = vi.fn(async () => true);
    const unlockVideo = vi.fn(async () => {});

    const tutorial = new TutorialScreenView(dispatch, {
      audioPreferencesStore: prefs,
      audioEngine: { unlockFromUserGesture: unlockAudio },
      videoController: { unlockFromUserGesture: unlockVideo },
    });
    expect(tutorial.id).toBe(ScreenId.TUTORIAL);
    tutorial.mount(root);

    const el = tutorial.getElement()!;
    const card = el.querySelector(".cv-tutorial-card") as HTMLElement;
    const header = card.firstElementChild as HTMLElement;
    expect(header.classList.contains(UI_CLASSES.TUTORIAL_HEADER)).toBe(true);

    const backBtn = header.querySelector(
      '[data-action="back-to-welcome"]',
    ) as HTMLButtonElement;
    expect(backBtn).toBeTruthy();
    expect(backBtn.classList.contains(UI_CLASSES.TUTORIAL_BACK_BTN)).toBe(true);
    expect(backBtn.getAttribute("aria-label")).toBe(
      UI_TEXT.TUTORIAL_BTN_BACK_ARIA,
    );
    expect(backBtn.querySelector("svg")).toBeTruthy();
    expect(header.firstElementChild).toBe(backBtn);
    expect(el.querySelector(".cv-button-stack")).toBeNull();

    backBtn.click();
    expect(unlockAudio).toHaveBeenCalledTimes(0);
    expect(unlockVideo).toHaveBeenCalledTimes(0);

    (card.querySelector('[data-action="confirm-insertion"]') as HTMLElement).click();
    expect(dispatched.map((d) => d.action)).toEqual([
      NavigationAction.BACK_TO_WELCOME,
      NavigationAction.CONFIRM_INSERTION,
    ]);
  });

  it("TutorialScreenView renders emoji-free segmented audio selector (Sin sonido | Con sonido), permission instructions, and idempotent gesture unlock", async () => {
    const { AudioPreferencesStore } = await import("../../src/experience/audio/audio-preferences-store");
    const prefs = new AudioPreferencesStore({
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    });
    const unlockAudio = vi.fn(async () => true);
    const unlockVideo = vi.fn(async () => {});

    const tutorial = new TutorialScreenView(dispatch, {
      audioPreferencesStore: prefs,
      audioEngine: { unlockFromUserGesture: unlockAudio },
      videoController: { unlockFromUserGesture: unlockVideo },
    });
    tutorial.mount(root);
    const el = tutorial.getElement()!;

    const section = el.querySelector(`.${UI_CLASSES.TUTORIAL_SOUND_SECTION}`) as HTMLElement;
    expect(section).toBeTruthy();
    expect(el.querySelector(".cv-tutorial-sound-card")).toBeNull();
    expect(el.querySelector('[data-action="toggle-sound"]')).toBeNull();
    expect(el.querySelector('[data-action="activate-sound"]')).toBeNull();
    expect(el.querySelector('[data-action="skip-sound"]')).toBeNull();

    expect((UI_TEXT as Record<string, unknown>).TUTORIAL_SOUND_TITLE).toBe(
      "Sonido de la experiencia",
    );
    expect((UI_TEXT as Record<string, unknown>).TUTORIAL_SOUND_HINT).toBe(
      "Recomendado si cuentas con audífonos",
    );
    expect((UI_TEXT as Record<string, unknown>).TUTORIAL_SOUND_OFF).toBe(
      "Sin sonido",
    );
    expect((UI_TEXT as Record<string, unknown>).TUTORIAL_SOUND_ON).toBe(
      "Con sonido",
    );
    expect(section.textContent).toContain("Sonido de la experiencia");
    expect(section.textContent).toContain("Recomendado si cuentas con audífonos");
    expect(el.textContent).toMatch(/permiso/i);

    const radioGroup = section.querySelector('[role="radiogroup"]') as HTMLElement;
    expect(radioGroup).toBeTruthy();

    const soundOffBtn = section.querySelector(
      '[data-action="sound-off"]',
    ) as HTMLButtonElement;
    const soundOnBtn = section.querySelector(
      '[data-action="sound-on"]',
    ) as HTMLButtonElement;
    expect(soundOffBtn).toBeTruthy();
    expect(soundOnBtn).toBeTruthy();
    expect(soundOffBtn.getAttribute("role")).toBe("radio");
    expect(soundOnBtn.getAttribute("role")).toBe("radio");
    expect(soundOffBtn.textContent).toBe("Sin sonido");
    expect(soundOnBtn.textContent).toBe("Con sonido");
    expect(soundOffBtn.getAttribute("aria-checked")).toBe("true");
    expect(soundOnBtn.getAttribute("aria-checked")).toBe("false");
    expect(
      soundOffBtn.classList.contains(UI_CLASSES.TUTORIAL_SOUND_OPTION_ACTIVE),
    ).toBe(true);
    expect(
      soundOnBtn.classList.contains(UI_CLASSES.TUTORIAL_SOUND_OPTION_ACTIVE),
    ).toBe(false);

    // Clicking already-active Sin sonido is idempotent
    soundOffBtn.click();
    expect(prefs.getPreferences().masterEnabled).toBe(false);
    expect(unlockAudio).toHaveBeenCalledTimes(0);
    expect(unlockVideo).toHaveBeenCalledTimes(0);

    // Selecting Con sonido activates Master + unlocks AudioEngine & SharedVideoController once
    soundOnBtn.click();
    expect(prefs.getPreferences().masterEnabled).toBe(true);
    expect(prefs.getPreferences().mediaMuted).toBe(false);
    expect(unlockAudio).toHaveBeenCalledTimes(1);
    expect(unlockVideo).toHaveBeenCalledTimes(1);
    expect(soundOffBtn.getAttribute("aria-checked")).toBe("false");
    expect(soundOnBtn.getAttribute("aria-checked")).toBe("true");
    expect(
      soundOnBtn.classList.contains(UI_CLASSES.TUTORIAL_SOUND_OPTION_ACTIVE),
    ).toBe(true);
    expect(
      soundOnBtn.classList.contains(UI_CLASSES.TUTORIAL_SOUND_OPTION_ON_ACTIVE),
    ).toBe(true);
    expect(dispatched).toHaveLength(0);

    // Re-clicking already-active Con sonido is idempotent with zero extra unlock calls
    soundOnBtn.click();
    expect(prefs.getPreferences().masterEnabled).toBe(true);
    expect(unlockAudio).toHaveBeenCalledTimes(1);
    expect(unlockVideo).toHaveBeenCalledTimes(1);

    // Switching back to Sin sonido mutes without calling unlock
    soundOffBtn.click();
    expect(prefs.getPreferences().masterEnabled).toBe(false);
    expect(prefs.getPreferences().mediaMuted).toBe(true);
    expect(unlockAudio).toHaveBeenCalledTimes(1);
    expect(unlockVideo).toHaveBeenCalledTimes(1);
    expect(soundOffBtn.getAttribute("aria-checked")).toBe("true");
    expect(soundOnBtn.getAttribute("aria-checked")).toBe("false");

    // External state reset + show() re-synchronizes segmented UI
    prefs.setMasterEnabled(true);
    tutorial.show();
    expect(soundOnBtn.getAttribute("aria-checked")).toBe("true");
    expect(soundOffBtn.getAttribute("aria-checked")).toBe("false");

    // Switching off and then confirming insertion keeps unlocks bounded
    soundOffBtn.click();
    (el.querySelector('[data-action="confirm-insertion"]') as HTMLElement).click();
    expect(unlockAudio).toHaveBeenCalledTimes(2);
    expect(dispatched.map((d) => d.action)).toEqual([
      NavigationAction.CONFIRM_INSERTION,
    ]);
  });

  it("ExperienceScreenView enters VR on show() and exits VR on hide()", () => {
    const mockScene = createMockScene();
    document.body.appendChild(mockScene);

    const experience = new ExperienceScreenView(dispatch, "vr");
    experience.mount(root);
    experience.show();

    expect(root.querySelector(".cv-badge")).toBeNull();
    expect(root.querySelectorAll(".cv-hud-topbar-actions button")).toHaveLength(2);
    expect(root.querySelector('[data-action="open-settings"]')).not.toBeNull();
    expect(root.querySelector('[data-action="request-exit"]')).not.toBeNull();
    expect(mockScene.enterVR).toHaveBeenCalledTimes(1);
    expect(mockScene.resize).not.toHaveBeenCalled();
    expect(mockScene.classList.contains(UI_CLASSES.SCENE_ACTIVE)).toBe(true);

    experience.hide();
    expect(mockScene.exitVR).toHaveBeenCalledTimes(1);
    expect(mockScene.classList.contains(UI_CLASSES.SCENE_ACTIVE)).toBe(false);
    experience.unmount();
  });

  it("ExperienceScreenView unlocks 2D touch look-controls and resizes viewport in 2D mode", () => {
    const mockScene = createMockScene();
    const removedStates: string[] = [];
    mockScene.removeState = (s) => removedStates.push(s);
    mockScene.renderer = { xr: { enabled: true } };

    const mockCamera = document.createElement("a-camera") as HTMLElement & {
      object3D?: { matrixAutoUpdate: boolean; updateMatrix: () => void };
      components?: Record<
        string,
        {
          touchStarted: boolean;
          mouseDown: boolean;
          data: { touchEnabled: boolean; enabled: boolean };
          addEventListeners: () => void;
        }
      >;
    };
    const updateMatrix = vi.fn();
    const addEventListeners = vi.fn();
    mockCamera.object3D = { matrixAutoUpdate: false, updateMatrix };
    mockCamera.components = {
      "look-controls": {
        touchStarted: true,
        mouseDown: true,
        data: { touchEnabled: false, enabled: false },
        addEventListeners,
      },
    };
    mockScene.appendChild(mockCamera);
    document.body.appendChild(mockScene);

    const experience = new ExperienceScreenView(dispatch, "2d");
    experience.mount(root);
    experience.show();

    // Flush exitVR microtask & requestAnimationFrame
    return vi.runAllTimersAsync().then(() => {
      expect(mockScene.exitVR).toHaveBeenCalledTimes(1);
      expect(mockScene.resize).toHaveBeenCalledTimes(1);
      expect(mockCamera.object3D?.matrixAutoUpdate).toBe(true);
      expect(updateMatrix).toHaveBeenCalled();
      expect(mockScene.renderer?.xr?.enabled).toBe(false);
      expect(mockCamera.components?.["look-controls"].touchStarted).toBe(false);
      expect(mockCamera.components?.["look-controls"].mouseDown).toBe(false);
      expect(mockCamera.components?.["look-controls"].data.touchEnabled).toBe(true);
      expect(addEventListeners).toHaveBeenCalled();
      expect(removedStates).toContain("vr-mode");
      experience.unmount();
    });
  });

  it("ExperienceScreenView dispatches REQUEST_EXIT on HUD click or native VR exit-vr, and suppresses exit-vr during programmatic exit", async () => {
    const mockScene = createMockScene();
    let resolveExitVR: () => void = () => {};
    mockScene.exitVR = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveExitVR = resolve;
        }),
    );
    document.body.appendChild(mockScene);

    const experience = new ExperienceScreenView(dispatch, "vr");
    experience.mount(root);
    experience.show();

    (experience.getElement()!.querySelector('[data-action="request-exit"]') as HTMLElement).click();
    expect(dispatched.map((d) => d.action)).toEqual([NavigationAction.REQUEST_EXIT]);

    mockScene.dispatchEvent(new CustomEvent("exit-vr"));
    expect(dispatched.map((d) => d.action)).toEqual([
      NavigationAction.REQUEST_EXIT,
      NavigationAction.REQUEST_EXIT,
    ]);

    // Programmatic exit via retainBackground() ignores exit-vr while in flight
    experience.retainBackground();
    expect(mockScene.style.display).toBe("block");
    expect(experience.getElement()!.classList.contains(UI_CLASSES.SCREEN_HIDDEN)).toBe(true);
    mockScene.dispatchEvent(new CustomEvent("exit-vr"));
    expect(dispatched).toHaveLength(2);

    resolveExitVR();
    await Promise.resolve();
    experience.unmount();
  });

  it("ExperienceScreenView handles enterVR/exitVR promise rejections without throwing", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const mockScene = createMockScene();
    mockScene.enterVR = vi.fn().mockRejectedValue(new Error("WebXR blocked"));
    mockScene.exitVR = vi.fn().mockRejectedValue(new Error("Exit failed"));
    document.body.appendChild(mockScene);

    const experience = new ExperienceScreenView(dispatch, "vr");
    experience.mount(root);
    experience.show();
    experience.hide();
    await Promise.resolve();
    await Promise.resolve();

    expect(warnSpy).toHaveBeenCalledTimes(2);
    experience.unmount();
  });

  it("ExitModalScreenView dispatches RESUME_TOUR, contextual SWITCH_TO_TOUCH / SWITCH_TO_VR, and CONFIRM_EXIT", () => {
    const modal = new ExitModalScreenView(dispatch);
    expect(modal.id).toBe(ScreenId.EXIT_MODAL);
    modal.mount(root);
    const el = modal.getElement()!;

    // Default VR mode shows switch-to-touch
    expect(
      el.querySelector('[data-action="switch-to-touch"]')?.textContent,
    ).toBe(UI_TEXT.EXIT_MODAL_BTN_SWITCH_TOUCH);

    (el.querySelector('[data-action="resume-tour"]') as HTMLElement).click();
    (el.querySelector('[data-action="switch-to-touch"]') as HTMLElement).click();
    (el.querySelector('[data-action="confirm-exit"]') as HTMLElement).click();

    // Switching to 2D Touch mode updates the button to switch-to-vr
    modal.setViewMode("2d");
    const vrBtn = el.querySelector('[data-action="switch-to-vr"]') as HTMLElement;
    expect(vrBtn).toBeTruthy();
    expect(vrBtn.textContent).toBe(UI_TEXT.EXIT_MODAL_BTN_SWITCH_VR);
    vrBtn.click();

    expect(dispatched.map((d) => d.action)).toEqual([
      NavigationAction.RESUME_TOUR,
      NavigationAction.SWITCH_TO_TOUCH,
      NavigationAction.CONFIRM_EXIT,
      NavigationAction.SWITCH_TO_VR,
    ]);
  });

  it("SurveyScreenView updates rating stars, submits via SurveySubmissionService, guards duplicate clicks, and supports skip", async () => {
    const calls: Array<{ url: string; body?: unknown }> = [];
    let resolvePost: (value: unknown) => void = () => {};

    const storage = {
      getItem: (key: string) =>
        key === SESSION_CONSTANTS.STORAGE_KEY
          ? "3f2b8c1e-5a4d-4e7b-9c12-8d6f0a1b2c3d"
          : null,
      setItem: () => {},
      removeItem: () => {},
    };
    const fetcher = {
      post: async <T = unknown>(url: string, body?: unknown): Promise<T> => {
        calls.push({ url, body });
        return (await new Promise<unknown>((resolve) => {
          resolvePost = resolve;
        })) as T;
      },
    };

    const survey = new SurveyScreenView(
      dispatch,
      new SurveySubmissionService(storage, fetcher),
    );
    survey.mount(root);
    survey.show();

    const el = survey.getElement()!;
    const ratingButtons = el.querySelectorAll("[data-rating]");
    expect(ratingButtons).toHaveLength(
      SURVEY_CONSTANTS.RATING.MAX - SURVEY_CONSTANTS.RATING.MIN + 1,
    );
    for (const btn of ratingButtons) {
      expect(btn.getAttribute("role")).toBe("radio");
    }

    const ratingLabelEl = el.querySelector(
      '[data-survey-rating-label="true"]',
    ) as HTMLElement;
    expect(ratingLabelEl).toBeTruthy();

    const feedbackInput = el.querySelector("#cv-feedback-input") as HTMLTextAreaElement;
    expect(feedbackInput.maxLength).toBe(SURVEY_CONSTANTS.FEEDBACK.MAX_LENGTH);

    // Selecting rating 2 activates buttons 1-2, sets aria-checked exclusively on 2, and updates verbal label
    (el.querySelector('[data-rating="2"]') as HTMLButtonElement).click();
    expect(ratingButtons[0].classList.contains(UI_CLASSES.RATING_ACTIVE)).toBe(true);
    expect(ratingButtons[1].classList.contains(UI_CLASSES.RATING_ACTIVE)).toBe(true);
    expect(ratingButtons[2].classList.contains(UI_CLASSES.RATING_ACTIVE)).toBe(false);
    expect(ratingButtons[0].getAttribute("aria-checked")).toBe("false");
    expect(ratingButtons[1].getAttribute("aria-checked")).toBe("true");
    expect(ratingButtons[2].getAttribute("aria-checked")).toBe("false");
    expect(ratingLabelEl.textContent).toBe("Regular");

    feedbackInput.value = "  Muy buena experiencia  ";

    const submitBtn = el.querySelector('[data-action="submit-survey"]') as HTMLButtonElement;
    submitBtn.click();
    submitBtn.click();

    // Immediately submits to backend and shows Thank-You confirmation before dispatching COMPLETE_SURVEY
    expect(dispatched).toHaveLength(0);
    expect(submitBtn.disabled).toBe(true);
    expect(calls).toEqual([
      {
        url: SURVEY_CONSTANTS.ENDPOINTS.SUBMIT,
        body: {
          sessionId: "3f2b8c1e-5a4d-4e7b-9c12-8d6f0a1b2c3d",
          rating: 2,
          feedback: "Muy buena experiencia",
        },
      },
    ]);

    const thankYouEl = el.querySelector(
      '[data-survey-thank-you="true"]',
    ) as HTMLElement;
    expect(thankYouEl).toBeTruthy();
    expect(thankYouEl.hidden).toBe(false);
    expect(thankYouEl.textContent).toContain("¡Gracias por tu visita!");

    // Auto-return timer dispatches COMPLETE_SURVEY exactly once
    vi.advanceTimersByTime(SURVEY_CONSTANTS.THANK_YOU_AUTO_RETURN_MS);
    expect(dispatched).toHaveLength(1);
    expect(dispatched[0]).toEqual({
      action: NavigationAction.COMPLETE_SURVEY,
      payload: {
        surveyAnswers: { rating: 2, feedback: "Muy buena experiencia" },
      },
    });

    // Clicking finish after auto-return does not dispatch a duplicate
    (thankYouEl.querySelector('[data-action="survey-finish"]') as HTMLButtonElement).click();
    expect(dispatched).toHaveLength(1);

    resolvePost({ ok: true });
    await vi.waitFor(() => expect(submitBtn.disabled).toBe(false));

    survey.show();
    expect(thankYouEl.hidden).toBe(true);
    (el.querySelector('[data-action="skip-survey"]') as HTMLElement).click();
    expect(dispatched[1].action).toBe(NavigationAction.SKIP_SURVEY);
  });

  it("src/style.css defines responsive splash layout classes, tokenized partner logo heights, desktop full-width symmetric footer, removes corner vignettes, and removes legacy brand carousel", () => {
    const cssPath = path.resolve(process.cwd(), "src/style.css");
    const styleCss = readCssWithImports(cssPath);

    expect(styleCss).toContain("--cv-splash-footer-max-width: 1440px");
    expect(styleCss).toContain("--cv-splash-footer-pad-inline");
    expect(styleCss).toContain("--cv-partner-logo-height-wide: 30px");
    expect(styleCss).toContain("--cv-partner-logo-height-horizontal: 32px");
    expect(styleCss).toContain("--cv-partner-logo-height-emblem: 40px");

    // Four corner background symbols removed from CSS and disk
    expect(styleCss).not.toContain("--cv-asset-bg-wixarika-constellation");
    expect(styleCss).not.toContain("--cv-asset-bg-naayeri-greca");
    expect(styleCss).not.toContain("--cv-asset-bg-odam-mitote");
    expect(styleCss).not.toContain("--cv-asset-bg-mexicanero-spiral");
    expect(styleCss).not.toContain(".cv-bg-spot");
    for (const removedBg of [
      "bg-wixarika-constellation.svg",
      "bg-naayeri-greca.svg",
      "bg-odam-mitote.svg",
      "bg-mexicanero-spiral.svg",
    ]) {
      expect(
        fs.existsSync(
          path.resolve(process.cwd(), "public/assets/backgrounds", removedBg),
        ),
      ).toBe(false);
    }

    expect(styleCss).toMatch(/\.cv-tsikuri-loader\s*\{[^}]*width:\s*clamp\(92px,\s*24vw,\s*136px\)/);
    expect(styleCss).toContain(".cv-splash-shell");
    expect(styleCss).toMatch(/\.cv-splash-shell\s*\{[^}]*flex:\s*1 0 auto/);
    expect(styleCss).toMatch(/\.cv-splash-shell\s*\{[^}]*max-width:\s*var\(--cv-splash-footer-max-width\)/);
    expect(styleCss).toMatch(/\.cv-splash-hero\s*\{[^}]*margin-block:\s*auto/);
    expect(styleCss).not.toMatch(/\.cv-splash-footer\s*\{[^}]*border-top:/);
    expect(styleCss).toMatch(/\.cv-splash-credits-list\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(styleCss).toContain("height: var(--cv-partner-logo-height-wide)");
    expect(styleCss).toContain("height: var(--cv-partner-logo-height-horizontal)");
    expect(styleCss).toContain("height: var(--cv-partner-logo-height-emblem)");
    expect(styleCss).toContain(".cv-splash-action-slot");
    expect(styleCss).toContain(".cv-splash-partners");
    expect(styleCss).toContain(".cv-splash-partner-logo--emblem");
    expect(styleCss).toContain("@media (min-width: 640px)");
    expect(styleCss).toContain("@media (min-width: 1024px)");
    expect(styleCss).toMatch(/@media\s*\(min-width:\s*1024px\)\s*\{[\s\S]*\.cv-splash-partners\s*\{[^}]*justify-content:\s*space-evenly/);
    expect(styleCss).toMatch(/@media\s*\(min-width:\s*1024px\)\s*\{[\s\S]*\.cv-splash-credits\s*\{[^}]*max-width:\s*none;[^}]*align-items:\s*flex-start/);
    expect(styleCss).toMatch(/@media\s*\(min-width:\s*1024px\)\s*\{[\s\S]*\.cv-splash-credits-list\s*\{[^}]*justify-content:\s*space-between/);
    expect(styleCss).toContain("@media (orientation: landscape) and (max-height: 520px)");
    expect(styleCss).not.toContain(".cv-splash-brand-carousel");
    expect(styleCss).toContain(`.${UI_CLASSES.SPLASH_CREDITS_LINK}`);
    expect(styleCss).toMatch(/\.cv-splash-credits-link\s*\{[^}]*text-decoration-style:\s*dotted/);
    expect(styleCss).not.toContain(".cv-splash-credits-header");
    expect(styleCss).not.toContain(".cv-splash-credits-trigger");
    expect(styleCss).not.toContain(".cv-developer-contacts");

    // Flat segmented tutorial audio styling without nested gradient cards or glowing dots
    expect(styleCss).toContain("--cv-tutorial-segmented-bg");
    expect(styleCss).toContain("--cv-tutorial-segmented-off-bg");
    expect(styleCss).toContain("--cv-tutorial-segmented-on-bg");
    expect(styleCss).toContain(".cv-tutorial-header");
    expect(styleCss).toMatch(/\.cv-tutorial-header\s*\{[^}]*grid-template-columns:\s*44px\s+minmax\(0,\s*1fr\)\s+44px/);
    expect(styleCss).toMatch(/\.cv-tutorial-header\s+\.cv-title\s*\{[^}]*text-align:\s*center/);
    expect(styleCss).toContain(".cv-tutorial-back-btn");
    expect(styleCss).toMatch(/\.cv-phone-silhouette\s*\{[^}]*align-items:\s*flex-end/);
    expect(styleCss).toMatch(/\.cv-center-notch\s*\{[^}]*height:\s*50%/);
    expect(styleCss).toContain(".cv-tutorial-sound-section");
    expect(styleCss).toContain(".cv-tutorial-sound-segmented");
    expect(styleCss).toContain(".cv-tutorial-sound-option");
    expect(styleCss).not.toContain(".cv-tutorial-sound-card");
    expect(styleCss).not.toContain(".cv-tutorial-sound-btn");
  });

  it("index.html includes design stylesheet and hides inactive <a-scene> to prevent FOUC", () => {
    const htmlPath = path.resolve(process.cwd(), "index.html");
    const indexHtml = fs.readFileSync(htmlPath, "utf8");

    expect(indexHtml).toContain('<link rel="stylesheet" href="/src/style.css"');
    expect(indexHtml).toContain("a-scene:not(.cv-scene--active)");
    expect(indexHtml).toContain("opacity: 0 !important");
    expect(indexHtml).toContain("visibility: hidden !important");
  });

  it("WelcomeScreenView and ExperienceScreenView omit any Eco Mode toggle while preserving primary navigation actions", () => {
    const welcome = new WelcomeScreenView(dispatch);
    welcome.mount(root);

    expect(root.querySelector('[data-action="toggle-eco"]')).toBeNull();
    expect(root.querySelector(".cv-eco-toggle-wrap")).toBeNull();
    expect(root.querySelector('[data-action="vr"]')).not.toBeNull();
    expect(root.querySelector('[data-action="2d"]')).not.toBeNull();
    welcome.unmount();

    const scene = createMockScene();
    document.body.appendChild(scene);

    const exp = new ExperienceScreenView(dispatch, "2d");
    exp.mount(root);

    expect(root.querySelector('[data-action="toggle-eco"]')).toBeNull();
    expect(root.querySelector('[data-action="request-exit"]')).not.toBeNull();
    exp.unmount();
  });

  it("scales EXPERIENCE_3D 2D HUD topbar, icon, and modal text sizes +20% and right-aligns topbar without .cv-badge", () => {
    const cssPath = path.resolve(process.cwd(), "src", "style.css");
    const styleCss = readCssWithImports(cssPath);

    expect(styleCss).not.toContain(".cv-badge");
    expect(styleCss).toMatch(/\.cv-hud-topbar\s*\{[^}]*justify-content:\s*flex-end/);
    expect(styleCss).toMatch(/\.cv-hud-topbar\s+\.cv-btn\s*\{[^}]*font-size:\s*17px/);
    expect(styleCss).toMatch(/\.cv-hud-exit-btn,\s*\.cv-hud-settings-btn\s*\{[^}]*font-size:\s*17px\s*!important/);
    expect(styleCss).toMatch(/\.cv-btn-icon\s*\{[^}]*font-size:\s*22px/);
    expect(styleCss).toMatch(/\.cv-modal-backdrop\s+\.cv-description\s*\{[^}]*font-size:\s*18px/);
  });

  it("WelcomeScreenView renders compact Modo ligero switch synced with PerformancePreferencesStore across VR/2D entry, Tutorial omits it, and ExperienceScreenView Settings toggles & resets it smoothly", async () => {
    const { PerformancePreferencesStore } = await import(
      "../../src/experience/performance-preferences-store"
    );
    const { PERFORMANCE_MODE } = await import("../../src/experience/constants");
    const memory = new Map<string, string>();
    const perfStore = new PerformancePreferencesStore({
      getItem: (k) => memory.get(k) ?? null,
      setItem: (k, v) => {
        memory.set(k, v);
      },
      removeItem: (k) => {
        memory.delete(k);
      },
    });

    const welcome = new WelcomeScreenView(dispatch, perfStore);
    welcome.mount(root);
    const welcomeEl = welcome.getElement()!;

    const welcomeSwitch = welcomeEl.querySelector(
      '[data-action="toggle-performance"]',
    ) as HTMLButtonElement;
    expect(welcomeSwitch).toBeTruthy();
    expect(welcomeSwitch.getAttribute("role")).toBe("switch");
    expect(welcomeSwitch.getAttribute("aria-checked")).toBe("false");
    expect(welcomeEl.textContent).toContain("Modo ligero");
    expect(welcomeEl.textContent).toContain(
      "Reduce detalles visuales para una mejor experiencia en dispositivos menos potentes",
    );

    // Switch row sits below title/subtitle and above the mode buttons
    const welcomeCardChildren = Array.from(
      welcomeEl.querySelector(".cv-welcome-card")!.children,
    );
    const descIdx = welcomeCardChildren.findIndex((c) =>
      c.classList.contains("cv-description"),
    );
    const perfIdx = welcomeCardChildren.findIndex((c) =>
      c.classList.contains(UI_CLASSES.PERF_SWITCH_ROW),
    );
    const stackIdx = welcomeCardChildren.findIndex((c) =>
      c.classList.contains("cv-button-stack"),
    );
    expect(perfIdx).toBeGreaterThan(descIdx);
    expect(perfIdx).toBeLessThan(stackIdx);

    // Toggling switch activates PERFORMANCE mode before entering VR or 2D Touch
    welcomeSwitch.click();
    expect(perfStore.getPreferences().mode).toBe(PERFORMANCE_MODE.PERFORMANCE);
    expect(welcomeSwitch.getAttribute("aria-checked")).toBe("true");
    expect(dispatched).toHaveLength(0);

    // Clicking the row toggles cleanly back to NORMAL and back to PERFORMANCE
    (welcomeEl.querySelector(`.${UI_CLASSES.PERF_SWITCH_ROW}`) as HTMLElement).click();
    expect(perfStore.getPreferences().mode).toBe(PERFORMANCE_MODE.NORMAL);
    expect(welcomeSwitch.getAttribute("aria-checked")).toBe("false");
    welcomeSwitch.click();
    expect(perfStore.getPreferences().mode).toBe(PERFORMANCE_MODE.PERFORMANCE);

    // TutorialScreenView stays focused on VR instructions + sound without duplicate performance controls
    const tutorial = new TutorialScreenView(dispatch);
    tutorial.mount(root);
    const tutorialEl = tutorial.getElement()!;
    expect(tutorialEl.querySelector('[data-action="performance-normal"]')).toBeNull();
    expect(tutorialEl.querySelector('[data-action="performance-high"]')).toBeNull();
    expect(tutorialEl.querySelector('[data-action="toggle-performance"]')).toBeNull();
    tutorial.unmount();

    // ExperienceScreenView Ajustes modal exposes Modo ligero switch and remounts active room cleanly
    const scene = createMockScene();
    const fadeOutSpy = vi.fn((cb?: () => void) => cb?.());
    const fadeInSpy = vi.fn((cb?: () => void) => cb?.());
    const camera = document.createElement("a-camera");
    const curtain = document.createElement("a-entity") as HTMLElement & {
      components?: Record<string, unknown>;
    };
    curtain.id = "cv-camera-curtain";
    curtain.components = {
      "cv-camera-curtain": {
        fadeOut: fadeOutSpy,
        fadeIn: fadeInSpy,
        setOpacity: vi.fn(),
        getOpacity: () => 0,
      },
    };
    camera.appendChild(curtain);
    scene.appendChild(camera);
    document.body.appendChild(scene);

    const mountSpy = vi.spyOn(ExhibitRoomBuilder, "mountRoom");
    const exp = new ExperienceScreenView(
      dispatch,
      "2d",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      perfStore,
    );
    exp.mount(root);
    exp.show();
    mountSpy.mockClear();
    fadeOutSpy.mockClear();
    fadeInSpy.mockClear();

    const expEl = exp.getElement()!;
    const settingsBtn = expEl.querySelector('[data-action="open-settings"]') as HTMLButtonElement;
    settingsBtn.click();
    const settingsModal = expEl.querySelector('[data-settings-modal="true"]') as HTMLElement;
    expect(settingsModal.hidden).toBe(false);

    const settingsSwitch = settingsModal.querySelector(
      '[data-action="toggle-performance"]',
    ) as HTMLButtonElement;
    expect(settingsSwitch).toBeTruthy();
    expect(settingsSwitch.getAttribute("role")).toBe("switch");
    expect(settingsSwitch.getAttribute("aria-checked")).toBe("true");

    // Toggling off opens confirmation modal without immediate store mutation or reload
    settingsSwitch.click();
    expect(perfStore.getPreferences().mode).toBe(PERFORMANCE_MODE.PERFORMANCE);
    expect(fadeOutSpy).not.toHaveBeenCalled();
    expect(mountSpy).not.toHaveBeenCalled();

    const confirmModal = expEl.querySelector(
      '[data-perf-confirm-modal="true"]',
    ) as HTMLElement;
    expect(confirmModal).toBeTruthy();
    expect(confirmModal.hidden).toBe(false);
    expect(confirmModal.textContent).toContain("recargará");

    // Cancelling keeps mode unchanged and does not reload
    const cancelBtn = confirmModal.querySelector(
      '[data-action="cancel-performance"]',
    ) as HTMLButtonElement;
    cancelBtn.click();
    expect(confirmModal.hidden).toBe(true);
    expect(perfStore.getPreferences().mode).toBe(PERFORMANCE_MODE.PERFORMANCE);
    expect(settingsSwitch.getAttribute("aria-checked")).toBe("true");
    expect(fadeOutSpy).not.toHaveBeenCalled();

    // Confirming toggles store, closes modals, fades curtain, and remounts room without any reload banner overlay
    settingsSwitch.click();
    expect(confirmModal.hidden).toBe(false);
    const confirmBtn = confirmModal.querySelector(
      '[data-action="confirm-performance"]',
    ) as HTMLButtonElement;
    confirmBtn.click();

    expect(expEl.querySelector('[data-perf-reloading="true"]')).toBeNull();
    expect(confirmModal.hidden).toBe(true);
    expect(perfStore.getPreferences().mode).toBe(PERFORMANCE_MODE.NORMAL);
    expect(settingsSwitch.getAttribute("aria-checked")).toBe("false");
    expect(settingsModal.hidden).toBe(true);
    expect(fadeOutSpy).toHaveBeenCalledTimes(1);
    expect(mountSpy).toHaveBeenCalledTimes(1);
    expect(fadeInSpy).toHaveBeenCalledTimes(1);

    // Re-enabling via confirm, then resetExperience() resets store and WelcomeScreenView.show() syncs switch back to false
    settingsBtn.click();
    settingsSwitch.click();
    confirmBtn.click();
    expect(perfStore.getPreferences().mode).toBe(PERFORMANCE_MODE.PERFORMANCE);
    exp.resetExperience();
    expect(perfStore.getPreferences().mode).toBe(PERFORMANCE_MODE.NORMAL);
    welcome.show();
    expect(welcomeSwitch.getAttribute("aria-checked")).toBe("false");

    exp.unmount();
    welcome.unmount();
  });

  it("enforces Telar de Cintura y Urdimbre Nocturna mineral tokens, local woff2 fonts, accessible viewport, and unclipped card/faja layout", () => {
    const cssPath = path.resolve(process.cwd(), "src/style.css");
    const styleCss = readCssWithImports(cssPath);
    const htmlPath = path.resolve(process.cwd(), "index.html");
    const indexHtml = fs.readFileSync(htmlPath, "utf8");
    const pkgJson = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), "package.json"), "utf8"),
    ) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };

    // Deep night background + Nayarit mineral accent tokens
    expect(styleCss).toContain("--cv-color-surface-base: #0B0F17");
    expect(styleCss).toContain("--cv-color-surface-container: #141923");
    expect(styleCss).toContain("--cv-color-surface-container-high: #1D2433");
    expect(styleCss).toContain("--cv-color-accent-cempasuchil: #E5A933");
    expect(styleCss).toContain("--cv-color-accent-cochinilla: #D44A3A");
    expect(styleCss).toContain("--cv-color-accent-turquesa: #1DA89D");
    expect(styleCss).toContain("--cv-color-text-bone: #F3EEE4");

    // Splash shell must not force min-height: 100% (which overflows by 2x faja height)
    expect(styleCss).not.toMatch(/\.cv-splash-shell\s*\{[^}]*min-height:\s*100%/);
    expect(styleCss).toContain("--cv-color-text-muted: #B8B1A5");

    // Zero orphaned purple M3 leftovers or undefined CSS variables
    expect(styleCss.toLowerCase()).not.toContain("#d0bcff");
    expect(styleCss).not.toContain("208, 188, 255");
    expect(styleCss).not.toContain("--cv-color-accent-cyan");
    expect(styleCss).toContain("--md-sys-color-on-secondary-container:");

    // Unclipped Nierika card/dialog geometry (no clip-path polygon truncation)
    const nierikaBlock = styleCss.match(/\.cv-nierika-card[\s\S]*?\}/)?.[0] ?? "";
    expect(nierikaBlock).not.toContain("clip-path");

    // Flow-contained faja borders (no position: absolute bottom: 0 crossing scroll)
    const fajaRule =
      styleCss.match(
        /\.cv-screen:not\(\.cv-screen--experience\):not\(\.cv-modal-backdrop\)::before[\s\S]*?\}/,
      )?.[0] ?? "";
    expect(fajaRule).not.toContain("position: absolute");

    // Modal backdrops (ExitModalScreenView in VR & Touch) center their dialog with safe scroll padding
    const modalBackdropRules = [
      ...styleCss.matchAll(/\.cv-modal-backdrop\s*\{[\s\S]*?\}/g),
    ]
      .map((m) => m[0])
      .join("\n");
    expect(modalBackdropRules).toMatch(/padding:\s*20px/);
    expect(modalBackdropRules).toMatch(/align-items:\s*center/);
    expect(styleCss).toMatch(
      /\.cv-modal-backdrop\s*>\s*\*\s*\{[^}]*margin-block:\s*auto/,
    );

    // Self-hosted local woff2 fonts with @font-face
    expect(styleCss).toContain('font-family: "Atkinson Hyperlegible Next"');
    expect(styleCss).toContain('font-family: "Bricolage Grotesque"');
    const fontUrlMatches = [...styleCss.matchAll(/url\(["']?(\/fonts\/[^"')]+\.woff2)["']?\)/g)];
    expect(fontUrlMatches.length).toBeGreaterThanOrEqual(4);
    for (const match of fontUrlMatches) {
      const fontDiskPath = path.resolve(process.cwd(), "public", match[1].replace(/^\//, ""));
      expect(fs.existsSync(fontDiskPath)).toBe(true);
    }

    // Accessible viewport (pinch-zoom enabled) and tokenized #vr-status-message
    const viewportMeta = indexHtml.match(/<meta[^>]*name="viewport"[^>]*>/i)?.[0] ?? "";
    expect(viewportMeta).not.toContain("user-scalable=no");
    const statusDiv = indexHtml.match(/<div[^>]*id="vr-status-message"[^>]*>/i)?.[0] ?? "";
    expect(statusDiv).not.toContain("style=");
    expect(styleCss).toContain("#vr-status-message");

    // Reconciled runtime dependencies in package.json
    expect(Object.keys(pkgJson.dependencies ?? {}).sort()).toEqual([
      "@libsql/client",
      "aframe",
      "bcryptjs",
      "chart.js",
      "jose",
    ]);
  });

  it("WelcomeScreenView displays accented VR copy, keeps Modo ligero above mode buttons, and Splash enforces readable >= 14px credits", () => {
    expect(UI_TEXT.WELCOME_VR_DESC).toBe(
      "Colócate los lentes para explorar en 3D",
    );

    const welcome = new WelcomeScreenView(dispatch);
    welcome.mount(root);
    const el = welcome.getElement()!;
    expect(el.textContent).toContain("Colócate los lentes para explorar en 3D");
    const perfRow = el.querySelector(`.${UI_CLASSES.PERF_SWITCH_ROW}`)!;
    const stack = el.querySelector(".cv-button-stack")!;
    expect(
      Boolean(perfRow.compareDocumentPosition(stack) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    welcome.unmount();

    const styleCss = readCssWithImports(
      path.resolve(process.cwd(), "src/style.css"),
    );
    expect(styleCss).toMatch(/\.cv-splash-credits-item\s*\{[^}]*font-size:\s*14px/);
  });

  it("TutorialScreenView adapts instructions, headings, and bespoke SVG illustrations for VR and TOUCH_2D modes inside cv-nierika-card", async () => {
    const { CULTURAL_ASSETS } = await import("../../src/screens/constants");
    const { ViewMode } = await import("../../src/navigation/types");

    const tutorial = new TutorialScreenView(dispatch);
    tutorial.mount(root);
    const el = tutorial.getElement()!;

    const card = el.querySelector(".cv-tutorial-card")!;
    expect(card.classList.contains(UI_CLASSES.NIERIKA_CARD)).toBe(true);

    // Default VR mode
    const vrImg = el.querySelector(".cv-guide-illustration img") as HTMLImageElement;
    expect(vrImg).toBeTruthy();
    expect(vrImg.getAttribute("src")).toBe(CULTURAL_ASSETS.TUTORIAL_VR_ICON);
    expect(
      fs.existsSync(
        path.resolve(
          process.cwd(),
          "public",
          CULTURAL_ASSETS.TUTORIAL_VR_ICON.replace(/^\//, ""),
        ),
      ),
    ).toBe(true);
    expect(el.querySelectorAll(".cv-instructions-list li")).toHaveLength(4);

    // Switch to 2D Touch mode
    tutorial.setViewMode(ViewMode.TOUCH_2D);
    expect(el.querySelector(".cv-title")?.textContent).toBe(
      UI_TEXT.TUTORIAL_2D_TITLE,
    );
    expect(vrImg.getAttribute("src")).toBe(CULTURAL_ASSETS.TUTORIAL_TOUCH_ICON);
    expect(
      fs.existsSync(
        path.resolve(
          process.cwd(),
          "public",
          CULTURAL_ASSETS.TUTORIAL_TOUCH_ICON.replace(/^\//, ""),
        ),
      ),
    ).toBe(true);
    const steps2d = Array.from(
      el.querySelectorAll(".cv-instructions-list li"),
    ).map((li) => li.textContent);
    expect(steps2d).toEqual([UI_TEXT.TUTORIAL_2D_STEP_1]);
    expect(el.querySelector('[data-action="sound-off"]')).toBeTruthy();
    expect(el.querySelector('[data-action="sound-on"]')).toBeTruthy();
    expect(el.querySelector('[data-action="confirm-insertion"]')).toBeTruthy();

    // Switch back to VR mode
    tutorial.setViewMode(ViewMode.VR);
    expect(el.querySelector(".cv-title")?.textContent).toBe(UI_TEXT.TUTORIAL_TITLE);
    expect(vrImg.getAttribute("src")).toBe(CULTURAL_ASSETS.TUTORIAL_VR_ICON);
    expect(el.querySelectorAll(".cv-instructions-list li")).toHaveLength(4);

    tutorial.unmount();
  });

  it("ExperienceScreenView enforces hybrid landscape lock in 2D mode, shows Portrait Guard with exit escape on vertical touch viewports, and unlocks on hide/reset", async () => {
    const { LandscapeOrientationController } = await import(
      "../../src/screens/landscape-orientation-controller"
    );

    const requestFullscreen = vi.fn(async () => {});
    const exitFullscreen = vi.fn(async () => {});
    let fullscreenActive = false;
    const lockLandscape = vi.fn(async () => {});
    const unlock = vi.fn();

    let currentViewport = { isPortrait: true, isTouchViewport: true };
    const listeners = new Set<(state: { isPortrait: boolean; isTouchViewport: boolean }) => void>();

    const controller = new LandscapeOrientationController({
      fullscreen: {
        requestFullscreen: async () => {
          fullscreenActive = true;
          await requestFullscreen();
        },
        exitFullscreen: async () => {
          fullscreenActive = false;
          await exitFullscreen();
        },
        isFullscreen: () => fullscreenActive,
      },
      orientation: {
        lockLandscape,
        unlock,
      },
      viewport: {
        getState: () => currentViewport,
        subscribe: (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      },
    });

    const scene = createMockScene();
    document.body.appendChild(scene);

    const exp = new ExperienceScreenView(
      dispatch,
      "2d",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      controller,
    );
    exp.mount(root);
    exp.show();

    await vi.waitFor(() => {
      expect(lockLandscape).toHaveBeenCalledTimes(1);
    });
    // Touch mode never forces native fullscreen entry.
    expect(requestFullscreen).not.toHaveBeenCalled();

    const guardEl = exp
      .getElement()!
      .querySelector('[data-portrait-guard="true"]') as HTMLElement;
    expect(guardEl).toBeTruthy();
    expect(guardEl.hidden).toBe(false);
    expect(guardEl.textContent).toContain("Gira tu teléfono a posición horizontal");

    // Rotating to landscape hides Portrait Guard and triggers scene.resize()
    (scene.resize as ReturnType<typeof vi.fn>).mockClear();
    currentViewport = { isPortrait: false, isTouchViewport: true };
    for (const listener of listeners) {
      listener(currentViewport);
    }
    expect(guardEl.hidden).toBe(true);
    expect(scene.resize).toHaveBeenCalled();

    // Rotating back to portrait reveals guard; clicking escape button dispatches REQUEST_EXIT
    currentViewport = { isPortrait: true, isTouchViewport: true };
    for (const listener of listeners) {
      listener(currentViewport);
    }
    expect(guardEl.hidden).toBe(false);
    const exitGuardBtn = guardEl.querySelector(
      '[data-action="portrait-guard-exit"]',
    ) as HTMLButtonElement;
    expect(exitGuardBtn).toBeTruthy();
    exitGuardBtn.click();
    expect(dispatched[dispatched.length - 1]?.action).toBe(
      NavigationAction.REQUEST_EXIT,
    );

    // Hiding / resetting unlocks orientation; no fullscreen was entered so none is exited
    exp.hide();
    await Promise.resolve();
    expect(unlock).toHaveBeenCalledTimes(1);
    expect(exitFullscreen).not.toHaveBeenCalled();
    expect(guardEl.hidden).toBe(true);

    exp.unmount();
  });

  it("ExperienceScreenView applies adaptive 2D FOV on entry, resizes and re-applies DPR on orientation/fullscreen dimension changes, avoids extra resizes on steady viewports, and restores VR FOV", async () => {
    const {
      LandscapeOrientationController,
      createBrowserViewportSource,
    } = await import("../../src/screens/landscape-orientation-controller");

    const updateProjectionMatrix = vi.fn();
    const applyPixelRatio = vi.fn();
    const scene = createMockScene() as MockSceneElement & {
      camera?: { fov?: number; updateProjectionMatrix?: () => void };
      components?: Record<string, { applyPixelRatio?: () => void }>;
    };
    scene.is = () => false;
    scene.camera = { fov: 80, updateProjectionMatrix };
    scene.components = {
      "cv-renderer-quality": { applyPixelRatio },
    };
    const cameraEl = document.createElement("a-camera");
    scene.appendChild(cameraEl);
    document.body.appendChild(scene);

    let currentViewport = {
      isPortrait: true,
      isTouchViewport: true,
      width: 390,
      height: 844,
    };
    const listeners = new Set<
      (state: {
        isPortrait: boolean;
        isTouchViewport: boolean;
        width?: number;
        height?: number;
      }) => void
    >();

    const controller = new LandscapeOrientationController({
      fullscreen: {
        requestFullscreen: async () => {},
        exitFullscreen: async () => {},
        isFullscreen: () => false,
      },
      orientation: {
        lockLandscape: async () => {},
        unlock: () => {},
      },
      viewport: {
        getState: () => currentViewport,
        subscribe: (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      },
    });

    const exp = new ExperienceScreenView(
      dispatch,
      "2d",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      controller,
    );
    exp.mount(root);
    exp.show();
    await vi.runAllTimersAsync();

    expect(cameraEl.getAttribute("fov")).toBe("80");
    expect(scene.camera.fov).toBe(80);
    expect(updateProjectionMatrix).toHaveBeenCalled();

    // Orientation / fullscreen change to 19.5:9 landscape updates FOV to 50, resizes scene, and re-applies DPR
    (scene.resize as ReturnType<typeof vi.fn>).mockClear();
    applyPixelRatio.mockClear();
    updateProjectionMatrix.mockClear();
    currentViewport = {
      isPortrait: false,
      isTouchViewport: true,
      width: 844,
      height: 390,
    };
    for (const listener of listeners) {
      listener(currentViewport);
    }

    expect(cameraEl.getAttribute("fov")).toBe("50");
    expect(scene.camera.fov).toBe(50);
    expect(updateProjectionMatrix).toHaveBeenCalled();
    expect(scene.resize).toHaveBeenCalledTimes(1);
    expect(applyPixelRatio).toHaveBeenCalledTimes(1);

    // Switching to VR restores default 80 deg vertical FOV
    exp.setViewMode("vr");
    expect(cameraEl.getAttribute("fov")).toBe("80");
    expect(scene.camera.fov).toBe(80);
    exp.unmount();

    // Steady-dimension 2D entry at 1280x720 sets FOV 57 and resizes exactly once
    const steadyScene = createMockScene() as MockSceneElement & {
      camera?: { fov?: number; updateProjectionMatrix?: () => void };
    };
    steadyScene.is = () => false;
    steadyScene.camera = { fov: 80, updateProjectionMatrix: vi.fn() };
    const steadyCamEl = document.createElement("a-camera");
    steadyScene.appendChild(steadyCamEl);
    document.body.innerHTML = "";
    document.body.appendChild(root);
    document.body.appendChild(steadyScene);

    const steadyController = new LandscapeOrientationController({
      fullscreen: {
        requestFullscreen: async () => {},
        exitFullscreen: async () => {},
        isFullscreen: () => false,
      },
      orientation: {
        lockLandscape: async () => {},
        unlock: () => {},
      },
      viewport: {
        getState: () => ({
          isPortrait: false,
          isTouchViewport: true,
          width: 1280,
          height: 720,
        }),
        subscribe: () => () => {},
      },
    });

    const steadyExp = new ExperienceScreenView(
      dispatch,
      "2d",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      steadyController,
    );
    steadyExp.mount(root);
    steadyExp.show();
    await vi.runAllTimersAsync();

    expect(steadyCamEl.getAttribute("fov")).toBe("57");
    expect(steadyScene.camera.fov).toBe(57);
    expect(steadyScene.resize).toHaveBeenCalledTimes(1);
    steadyExp.unmount();

    // Browser viewport source subscribes to fullscreenchange and cleans up listeners
    const browserSource = createBrowserViewportSource();
    const browserListener = vi.fn();
    const unsub = browserSource.subscribe(browserListener);
    document.dispatchEvent(new Event("fullscreenchange"));
    expect(browserListener).toHaveBeenCalledTimes(1);
    expect(typeof browserSource.getState().width).toBe("number");
    expect(typeof browserSource.getState().height).toBe("number");
    unsub();
    document.dispatchEvent(new Event("fullscreenchange"));
    expect(browserListener).toHaveBeenCalledTimes(1);
  });

  it("TutorialScreenView and ExitModalScreenView gate VR entry on synchronous iOS motion permission and offer 2D fallback on denial", async () => {
    const { MotionPermissionController } = await import(
      "../../src/experience/motion-permission-controller"
    );

    const deniedController = new MotionPermissionController({
      isSecureContext: () => true,
      requestPermission: vi.fn().mockResolvedValue("denied"),
    });
    const tutorialDispatch = vi.fn();
    const tutorial = new TutorialScreenView(tutorialDispatch, {
      motionPermissionController: deniedController,
    });
    tutorial.mount(root);
    tutorial.setViewMode(ViewMode.VR);
    tutorial.show();

    const startBtn = root.querySelector(
      '[data-action="confirm-insertion"]',
    ) as HTMLButtonElement;
    startBtn.click();

    const alertBox = root.querySelector(
      '[data-motion-permission-alert="true"]',
    ) as HTMLElement;
    await vi.waitFor(() => {
      expect(alertBox.hidden).toBe(false);
    });
    expect(tutorialDispatch).not.toHaveBeenCalledWith(
      NavigationAction.CONFIRM_INSERTION,
    );

    const fallbackBtn = root.querySelector(
      '[data-action="motion-fallback-touch"]',
    ) as HTMLButtonElement;
    fallbackBtn.click();
    expect(tutorialDispatch).toHaveBeenNthCalledWith(1, NavigationAction.SELECT_2D);
    expect(tutorialDispatch).toHaveBeenNthCalledWith(
      2,
      NavigationAction.CONFIRM_INSERTION,
    );
    tutorial.unmount();

    const exitDispatch = vi.fn();
    const exitModal = new ExitModalScreenView(
      exitDispatch,
      ViewMode.VR,
      deniedController,
    );
    exitModal.mount(root);
    exitModal.show();

    (root.querySelector('[data-action="resume-tour"]') as HTMLButtonElement).click();
    await Promise.resolve();
    await Promise.resolve();

    expect(exitDispatch).not.toHaveBeenCalledWith(NavigationAction.RESUME_TOUR);
    (
      root.querySelector(
        '[data-action="motion-fallback-touch"]',
      ) as HTMLButtonElement
    ).click();
    expect(exitDispatch).toHaveBeenCalledWith(NavigationAction.SWITCH_TO_TOUCH);
    exitModal.unmount();
  });

  it("ExperienceScreenView routes CARDBOARD_STEREO through CardboardStereoSession with VR Portrait Guard and Cardboard exit overlay without calling scene.enterVR", async () => {
    const { LandscapeOrientationController } = await import(
      "../../src/screens/landscape-orientation-controller"
    );
    const { VR_PRESENTATION_MODE } = await import(
      "../../src/experience/constants"
    );
    const { CardboardStereoSession } = await import(
      "../../src/experience/cardboard-stereo-session"
    );

    const requestFullscreen = vi.fn();
    const lockLandscape = vi.fn();
    let currentViewport = {
      isPortrait: true,
      isTouchViewport: true,
      width: 390,
      height: 844,
    };
    const vpListeners = new Set<(state: typeof currentViewport) => void>();

    const orientationController = new LandscapeOrientationController({
      fullscreen: {
        requestFullscreen,
        exitFullscreen: vi.fn(),
        isFullscreen: () => false,
      },
      orientation: {
        lockLandscape,
        unlock: vi.fn(),
      },
      viewport: {
        getState: () => currentViewport,
        subscribe: (listener) => {
          vpListeners.add(listener);
          return () => vpListeners.delete(listener);
        },
      },
    });

    const scene = document.createElement("a-scene") as HTMLElement & {
      play: ReturnType<typeof vi.fn>;
      pause: ReturnType<typeof vi.fn>;
      resize: ReturnType<typeof vi.fn>;
      enterVR: ReturnType<typeof vi.fn>;
      exitVR: ReturnType<typeof vi.fn>;
      addState: ReturnType<typeof vi.fn>;
      removeState: ReturnType<typeof vi.fn>;
      is: ReturnType<typeof vi.fn>;
      emit: (name: string) => void;
      renderer: {
        autoClear: boolean;
        xr: { enabled: boolean };
        render: ReturnType<typeof vi.fn>;
        setScissorTest: ReturnType<typeof vi.fn>;
        setScissor: ReturnType<typeof vi.fn>;
        setViewport: ReturnType<typeof vi.fn>;
        clear: ReturnType<typeof vi.fn>;
        getSize: ReturnType<typeof vi.fn>;
      };
    };
    const states = new Set<string>();
    scene.play = vi.fn();
    scene.pause = vi.fn();
    scene.resize = vi.fn();
    scene.enterVR = vi.fn();
    scene.exitVR = vi.fn();
    scene.addState = vi.fn((s: string) => states.add(s));
    scene.removeState = vi.fn((s: string) => states.delete(s));
    scene.is = vi.fn((s: string) => states.has(s));
    scene.emit = (name: string) => {
      scene.dispatchEvent(new Event(name));
    };
    scene.renderer = {
      autoClear: true,
      xr: { enabled: false },
      render: vi.fn(),
      setScissorTest: vi.fn(),
      setScissor: vi.fn(),
      setViewport: vi.fn(),
      clear: vi.fn(),
      getSize: vi.fn((out: { x: number; y: number }) => {
        out.x = currentViewport.width;
        out.y = currentViewport.height;
        return out;
      }),
    };
    document.body.appendChild(scene);

    const stereoSession = new CardboardStereoSession({
      createStereoCamera: () => ({
        aspect: 1,
        eyeSep: 0,
        cameraL: {},
        cameraR: {},
        update: vi.fn(),
      }),
    });

    const dispatch = vi.fn();
    const exp = new ExperienceScreenView(
      dispatch,
      ViewMode.VR,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      orientationController,
      () => VR_PRESENTATION_MODE.CARDBOARD_STEREO,
      stereoSession,
    );
    exp.mount(root);
    exp.show();

    expect(scene.enterVR).not.toHaveBeenCalled();
    expect(stereoSession.isActive()).toBe(true);
    expect(requestFullscreen).not.toHaveBeenCalled();
    expect(lockLandscape).not.toHaveBeenCalled();

    const portraitGuard = root.querySelector(
      '[data-portrait-guard="true"]',
    ) as HTMLElement;
    const cardboardOverlay = root.querySelector(
      '[data-cardboard-overlay="true"]',
    ) as HTMLElement;
    expect(portraitGuard.hidden).toBe(false);
    expect(cardboardOverlay.hidden).toBe(true);

    // Rotate to landscape
    currentViewport = {
      isPortrait: false,
      isTouchViewport: true,
      width: 844,
      height: 390,
    };
    vpListeners.forEach((fn) => fn(currentViewport));

    expect(portraitGuard.hidden).toBe(true);
    expect(cardboardOverlay.hidden).toBe(false);

    // Click Cardboard close control -> exits CardboardStereoSession -> dispatches REQUEST_EXIT
    const exitBtn = root.querySelector(
      '[data-action="cardboard-exit-vr"]',
    ) as HTMLButtonElement;
    exitBtn.click();

    expect(stereoSession.isActive()).toBe(false);
    expect(scene.exitVR).not.toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledWith(NavigationAction.REQUEST_EXIT);

    exp.unmount();
    scene.remove();
  });

  it("ExperienceScreenView cancels pending viewport-sync requestAnimationFrame handles on hide() and unmount()", () => {
    const rafSpy = vi
      .spyOn(globalThis, "requestAnimationFrame")
      .mockReturnValue(4242);
    const cafSpy = vi
      .spyOn(globalThis, "cancelAnimationFrame")
      .mockImplementation(() => {});

    const scene = document.createElement("a-scene") as HTMLElement & {
      play?: () => void;
      pause?: () => void;
      resize?: () => void;
    };
    scene.play = vi.fn();
    scene.pause = vi.fn();
    scene.resize = vi.fn();
    document.body.appendChild(scene);

    const exp = new ExperienceScreenView(dispatch);
    exp.setViewMode(ViewMode.TOUCH_2D);
    exp.mount(root);
    exp.show();

    expect(rafSpy).toHaveBeenCalled();
    exp.hide();
    expect(cafSpy).toHaveBeenCalledWith(4242);

    cafSpy.mockClear();
    exp.show();
    exp.unmount();
    expect(cafSpy).toHaveBeenCalledWith(4242);

    rafSpy.mockRestore();
    cafSpy.mockRestore();
    scene.remove();
  });

  it("IosMotionAlertController renders hidden alert, switches messages by permission state, invokes fallback callback, and cleans up on destroy()", async () => {
    const { IosMotionAlertController } = await import(
      "../../src/screens/ios-motion-alert"
    );
    const { MOTION_PERMISSION_STATE } = await import(
      "../../src/experience/constants"
    );

    const onFallback = vi.fn();
    const ctrl = new IosMotionAlertController({ onFallbackToTouch: onFallback });
    root.appendChild(ctrl.element);

    expect(ctrl.element.hidden).toBe(true);
    ctrl.showForPermissionState(MOTION_PERMISSION_STATE.INSECURE_CONTEXT);
    expect(ctrl.element.hidden).toBe(false);
    expect(ctrl.element.textContent).toContain(
      UI_TEXT.MOTION_PERMISSION_INSECURE_DESC,
    );

    const fallbackBtn = ctrl.element.querySelector(
      '[data-action="motion-fallback-touch"]',
    ) as HTMLButtonElement;
    fallbackBtn.click();
    expect(onFallback).toHaveBeenCalledTimes(1);
    expect(ctrl.element.hidden).toBe(true);

    ctrl.destroy();
    fallbackBtn.click();
    expect(onFallback).toHaveBeenCalledTimes(1);
  });
});

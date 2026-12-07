import { ScreenId, NavigationAction, ViewMode } from "../navigation/index";
import type { ScreenView, NavigationDispatcher } from "./base-screen";
import { CULTURAL_ASSETS, UI_CLASSES, UI_TEXT } from "./constants";
import {
  getSharedVideoController,
  type SharedVideoController,
} from "../experience/shared-video-controller";
import {
  AudioPreferencesStore,
  getSharedAudioPreferencesStore,
} from "../experience/audio/audio-preferences-store";
import {
  AudioEngine,
  getSharedAudioEngine,
} from "../experience/audio/audio-engine";
import { MOTION_PERMISSION_STATE } from "../experience/constants";
import {
  getSharedMotionPermissionController,
  isMotionPermissionAllowed,
  type MotionPermissionController,
} from "../experience/motion-permission-controller";

export interface TutorialScreenOptions {
  readonly audioPreferencesStore?: AudioPreferencesStore;
  readonly audioEngine?: Pick<AudioEngine, "unlockFromUserGesture">;
  readonly videoController?: Pick<
    SharedVideoController,
    "unlockFromUserGesture"
  >;
  readonly motionPermissionController?: MotionPermissionController;
}

const SVG_NS = "http://www.w3.org/2000/svg";

const SOUND_ACTIONS = {
  OFF: "sound-off",
  ON: "sound-on",
} as const;

function createBackArrowSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "20");
  svg.setAttribute("height", "20");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");

  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", "M19 12H5M12 19l-7-7 7-7");
  svg.appendChild(path);
  return svg;
}

export class TutorialScreenView implements ScreenView {
  public readonly id = ScreenId.TUTORIAL;
  private container: HTMLElement | null = null;
  private readonly dispatch: NavigationDispatcher;
  private readonly audioPreferencesStore: AudioPreferencesStore;
  private readonly audioEngine: Pick<AudioEngine, "unlockFromUserGesture">;
  private readonly videoController: Pick<
    SharedVideoController,
    "unlockFromUserGesture"
  >;
  private readonly motionPermissionController: MotionPermissionController;
  private soundOffBtnEl: HTMLButtonElement | null = null;
  private soundOnBtnEl: HTMLButtonElement | null = null;
  private titleEl: HTMLHeadingElement | null = null;
  private illustrationImgEl: HTMLImageElement | null = null;
  private stepsListEl: HTMLOListElement | null = null;
  private motionAlertEl: HTMLElement | null = null;
  private motionAlertTextEl: HTMLElement | null = null;
  private viewMode: string = ViewMode.VR;

  constructor(
    dispatch: NavigationDispatcher,
    options: TutorialScreenOptions = {},
  ) {
    this.dispatch = dispatch;
    this.audioPreferencesStore =
      options.audioPreferencesStore ?? getSharedAudioPreferencesStore();
    this.audioEngine = options.audioEngine ?? getSharedAudioEngine();
    this.videoController = options.videoController ?? getSharedVideoController();
    this.motionPermissionController =
      options.motionPermissionController ??
      getSharedMotionPermissionController();
  }

  public mount(parent: HTMLElement): void {
    if (this.container) {
      return;
    }

    const element = document.createElement("section");
    element.className = `${UI_CLASSES.SCREEN_CONTAINER} cv-screen--tutorial`;
    element.setAttribute("data-screen-id", this.id);

    const card = document.createElement("div");
    card.className = `${UI_CLASSES.NIERIKA_CARD} cv-tutorial-card`;

    const header = document.createElement("div");
    header.className = UI_CLASSES.TUTORIAL_HEADER;

    const backButton = document.createElement("button");
    backButton.type = "button";
    backButton.className = UI_CLASSES.TUTORIAL_BACK_BTN;
    backButton.setAttribute("data-action", "back-to-welcome");
    backButton.setAttribute("aria-label", UI_TEXT.TUTORIAL_BTN_BACK_ARIA);
    backButton.appendChild(createBackArrowSvg());
    backButton.addEventListener("click", (event) => {
      event.stopPropagation();
      this.dispatch(NavigationAction.BACK_TO_WELCOME);
    });

    const title = document.createElement("h2");
    title.className = "cv-title";
    this.titleEl = title;

    header.append(backButton, title);

    const illustration = document.createElement("div");
    illustration.className = "cv-guide-illustration";

    const illustrationImg = document.createElement("img");
    illustrationImg.className = "cv-guide-illustration__img";
    illustrationImg.decoding = "async";
    this.illustrationImgEl = illustrationImg;
    illustration.appendChild(illustrationImg);

    const list = document.createElement("ol");
    list.className = "cv-instructions-list";
    this.stepsListEl = list;
    this.syncModeContent();

    const soundSection = document.createElement("div");
    soundSection.className = UI_CLASSES.TUTORIAL_SOUND_SECTION;

    const soundHeader = document.createElement("div");
    soundHeader.className = UI_CLASSES.TUTORIAL_SOUND_HEADER;

    const soundTitle = document.createElement("p");
    soundTitle.id = "cv-tutorial-sound-title";
    soundTitle.className = UI_CLASSES.TUTORIAL_SOUND_TEXT;
    soundTitle.textContent = UI_TEXT.TUTORIAL_SOUND_TITLE;

    const soundHint = document.createElement("p");
    soundHint.className = UI_CLASSES.TUTORIAL_SOUND_HINT;
    soundHint.textContent = UI_TEXT.TUTORIAL_SOUND_HINT;

    soundHeader.append(soundTitle, soundHint);

    const segmentedControl = document.createElement("div");
    segmentedControl.className = UI_CLASSES.TUTORIAL_SOUND_SEGMENTED;
    segmentedControl.setAttribute("role", "radiogroup");
    segmentedControl.setAttribute("aria-labelledby", soundTitle.id);

    const soundOffBtn = this.createSoundOptionButton(
      SOUND_ACTIONS.OFF,
      UI_TEXT.TUTORIAL_SOUND_OFF,
      false,
    );
    const soundOnBtn = this.createSoundOptionButton(
      SOUND_ACTIONS.ON,
      UI_TEXT.TUTORIAL_SOUND_ON,
      true,
    );
    this.soundOffBtnEl = soundOffBtn;
    this.soundOnBtnEl = soundOnBtn;
    this.syncSoundSelector();

    segmentedControl.append(soundOffBtn, soundOnBtn);
    soundSection.append(soundHeader, segmentedControl);

    const startButton = document.createElement("button");
    startButton.type = "button";
    startButton.className = UI_CLASSES.BUTTON_PRIMARY;
    startButton.setAttribute("data-action", "confirm-insertion");

    const btnLabel = document.createElement("span");
    btnLabel.textContent = UI_TEXT.TUTORIAL_BTN_START;
    startButton.appendChild(btnLabel);

    const motionAlert = document.createElement("div");
    motionAlert.className = UI_CLASSES.MOTION_ALERT_BOX;
    motionAlert.setAttribute("data-motion-permission-alert", "true");
    motionAlert.setAttribute("role", "alert");
    motionAlert.hidden = true;

    const motionAlertText = document.createElement("p");
    motionAlertText.className = UI_CLASSES.MOTION_ALERT_TEXT;
    motionAlertText.textContent = UI_TEXT.MOTION_PERMISSION_DENIED_DESC;

    const motionFallbackBtn = document.createElement("button");
    motionFallbackBtn.type = "button";
    motionFallbackBtn.className = `${UI_CLASSES.BUTTON_SECONDARY} ${UI_CLASSES.MOTION_ALERT_ACTION}`;
    motionFallbackBtn.setAttribute("data-action", "motion-fallback-touch");
    motionFallbackBtn.textContent = UI_TEXT.EXIT_MODAL_BTN_SWITCH_TOUCH;
    motionFallbackBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      this.hideMotionAlert();
      this.dispatch(NavigationAction.SELECT_2D);
      this.dispatch(NavigationAction.CONFIRM_INSERTION);
    });

    motionAlert.append(motionAlertText, motionFallbackBtn);
    this.motionAlertEl = motionAlert;
    this.motionAlertTextEl = motionAlertText;

    startButton.addEventListener("click", (event) => {
      event.stopPropagation();
      this.hideMotionAlert();
      void this.audioEngine.unlockFromUserGesture();
      void this.videoController.unlockFromUserGesture();

      if (
        this.viewMode === ViewMode.VR &&
        (this.motionPermissionController.requiresExplicitPermission() ||
          !this.motionPermissionController.isSecureContext())
      ) {
        void this.motionPermissionController
          .requestFromUserGesture()
          .then((state) => {
            if (isMotionPermissionAllowed(state)) {
              this.dispatch(NavigationAction.CONFIRM_INSERTION);
            } else {
              this.showMotionAlert(
                state === MOTION_PERMISSION_STATE.INSECURE_CONTEXT
                  ? UI_TEXT.MOTION_PERMISSION_INSECURE_DESC
                  : UI_TEXT.MOTION_PERMISSION_DENIED_DESC,
              );
            }
          });
        return;
      }

      this.dispatch(NavigationAction.CONFIRM_INSERTION);
    });

    card.append(
      header,
      illustration,
      list,
      soundSection,
      motionAlert,
      startButton,
    );
    element.appendChild(card);

    parent.appendChild(element);
    this.container = element;
  }

  public setViewMode(viewMode: string): void {
    this.viewMode = viewMode;
    this.syncModeContent();
  }

  public unmount(): void {
    this.soundOffBtnEl = null;
    this.soundOnBtnEl = null;
    this.titleEl = null;
    this.illustrationImgEl = null;
    this.stepsListEl = null;
    this.motionAlertEl = null;
    this.motionAlertTextEl = null;
    if (this.container) {
      this.container.remove();
      this.container = null;
    }
  }

  public show(): void {
    this.hideMotionAlert();
    this.syncModeContent();
    this.syncSoundSelector();
    if (this.container) {
      this.container.classList.add(UI_CLASSES.SCREEN_ACTIVE);
      this.container.classList.remove(UI_CLASSES.SCREEN_HIDDEN);
    }
  }

  private showMotionAlert(message: string): void {
    if (this.motionAlertTextEl) {
      this.motionAlertTextEl.textContent = message;
    }
    if (this.motionAlertEl) {
      this.motionAlertEl.hidden = false;
    }
  }

  private hideMotionAlert(): void {
    if (this.motionAlertEl) {
      this.motionAlertEl.hidden = true;
    }
  }

  private syncModeContent(): void {
    const isTouch = this.viewMode === ViewMode.TOUCH_2D;
    if (this.titleEl) {
      this.titleEl.textContent = isTouch
        ? UI_TEXT.TUTORIAL_2D_TITLE
        : UI_TEXT.TUTORIAL_TITLE;
    }
    if (this.illustrationImgEl) {
      this.illustrationImgEl.src = isTouch
        ? CULTURAL_ASSETS.TUTORIAL_TOUCH_ICON
        : CULTURAL_ASSETS.TUTORIAL_VR_ICON;
      this.illustrationImgEl.alt = isTouch
        ? UI_TEXT.TUTORIAL_ILLUSTRATION_2D_ALT
        : UI_TEXT.TUTORIAL_ILLUSTRATION_VR_ALT;
    }
    if (this.stepsListEl) {
      const steps = isTouch
        ? [UI_TEXT.TUTORIAL_2D_STEP_1]
        : [
            UI_TEXT.TUTORIAL_STEP_1,
            UI_TEXT.TUTORIAL_STEP_2,
            UI_TEXT.TUTORIAL_STEP_3,
            UI_TEXT.TUTORIAL_STEP_4,
          ];
      this.stepsListEl.classList.toggle(
        "cv-instructions-list--single",
        steps.length === 1,
      );
      this.stepsListEl.replaceChildren();
      for (const stepText of steps) {
        const item = document.createElement("li");
        item.textContent = stepText;
        this.stepsListEl.appendChild(item);
      }
    }
  }

  private createSoundOptionButton(
    action: string,
    label: string,
    targetEnabled: boolean,
  ): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = UI_CLASSES.TUTORIAL_SOUND_OPTION;
    button.setAttribute("role", "radio");
    button.setAttribute("data-action", action);
    button.textContent = label;
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      this.setAudioSelection(targetEnabled);
    });
    return button;
  }

  private setAudioSelection(enabled: boolean): void {
    const currentEnabled =
      this.audioPreferencesStore.getPreferences().masterEnabled;
    if (currentEnabled === enabled) {
      return;
    }
    this.audioPreferencesStore.setMasterEnabled(enabled);
    if (enabled) {
      void this.audioEngine.unlockFromUserGesture();
      void this.videoController.unlockFromUserGesture();
    }
    this.syncSoundSelector();
  }

  private syncSoundSelector(): void {
    if (!this.soundOffBtnEl || !this.soundOnBtnEl) {
      return;
    }
    const enabled = this.audioPreferencesStore.getPreferences().masterEnabled;
    this.soundOffBtnEl.setAttribute("aria-checked", String(!enabled));
    this.soundOnBtnEl.setAttribute("aria-checked", String(enabled));

    this.soundOffBtnEl.classList.toggle(
      UI_CLASSES.TUTORIAL_SOUND_OPTION_ACTIVE,
      !enabled,
    );
    this.soundOnBtnEl.classList.toggle(
      UI_CLASSES.TUTORIAL_SOUND_OPTION_ACTIVE,
      enabled,
    );
    this.soundOnBtnEl.classList.toggle(
      UI_CLASSES.TUTORIAL_SOUND_OPTION_ON_ACTIVE,
      enabled,
    );
  }

  public hide(): void {
    if (this.container) {
      this.container.classList.remove(UI_CLASSES.SCREEN_ACTIVE);
      this.container.classList.add(UI_CLASSES.SCREEN_HIDDEN);
    }
  }

  public getElement(): HTMLElement | null {
    return this.container;
  }
}

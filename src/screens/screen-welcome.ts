import { ScreenId, NavigationAction } from "../navigation/index";
import type { ScreenView, NavigationDispatcher } from "./base-screen";
import { UI_CLASSES, UI_TEXT, CULTURAL_ASSETS } from "./constants";
import { createPerformanceSwitchRow } from "./performance-switch";
import { getSharedVideoController } from "../experience/shared-video-controller";
import {
  getSharedPerformancePreferencesStore,
  type PerformancePreferencesStore,
} from "../experience/performance-preferences-store";

export class WelcomeScreenView implements ScreenView {
  public readonly id = ScreenId.WELCOME;
  private container: HTMLElement | null = null;
  private readonly dispatch: NavigationDispatcher;
  private readonly performancePreferencesStore: PerformancePreferencesStore;
  private syncPerformanceSwitch: (() => void) | null = null;

  constructor(
    dispatch: NavigationDispatcher,
    performancePreferencesStore?: PerformancePreferencesStore,
  ) {
    this.dispatch = dispatch;
    this.performancePreferencesStore =
      performancePreferencesStore ?? getSharedPerformancePreferencesStore();
  }

  public mount(parent: HTMLElement): void {
    if (this.container) {
      return;
    }

    const element = document.createElement("section");
    element.className = `${UI_CLASSES.SCREEN_CONTAINER} cv-screen--welcome`;
    element.setAttribute("data-screen-id", this.id);

    const card = document.createElement("div");
    card.className = `${UI_CLASSES.NIERIKA_CARD} cv-welcome-card`;

    const title = document.createElement("h1");
    title.className = "cv-title";
    title.textContent = UI_TEXT.WELCOME_HERO;

    const description = document.createElement("p");
    description.className = "cv-description";
    description.textContent = UI_TEXT.WELCOME_SUBTITLE;

    const buttonStack = document.createElement("div");
    buttonStack.className = "cv-button-stack";

    // Mode Card 1: VR Mode
    const vrButton = document.createElement("button");
    vrButton.type = "button";
    vrButton.className = UI_CLASSES.MODE_CARD_VR;
    vrButton.setAttribute("data-action", "vr");

    const vrIconBox = document.createElement("div");
    vrIconBox.className = "cv-mode-card__icon-box";
    const vrIcon = document.createElement("img");
    vrIcon.src = CULTURAL_ASSETS.MODE_VR_ICON;
    vrIcon.alt = "Visor VR";
    vrIconBox.appendChild(vrIcon);

    const vrInfo = document.createElement("div");
    vrInfo.className = "cv-mode-card__info";

    const vrBadge = document.createElement("span");
    vrBadge.className = "cv-mode-card__badge";
    vrBadge.textContent = UI_TEXT.WELCOME_VR_BADGE;

    const vrTitle = document.createElement("span");
    vrTitle.className = "cv-mode-card__title";
    vrTitle.textContent = UI_TEXT.WELCOME_BTN_VR;

    const vrDesc = document.createElement("span");
    vrDesc.className = "cv-mode-card__desc";
    vrDesc.textContent = UI_TEXT.WELCOME_VR_DESC;

    vrInfo.append(vrBadge, vrTitle, vrDesc);
    vrButton.append(vrIconBox, vrInfo);

    vrButton.addEventListener("click", (event) => {
      event.stopPropagation();
      void getSharedVideoController().unlockFromUserGesture();
      this.dispatch(NavigationAction.SELECT_VR);
    });

    // Mode Card 2: Touch / Giro Mode
    const touchButton = document.createElement("button");
    touchButton.type = "button";
    touchButton.className = UI_CLASSES.MODE_CARD_TOUCH;
    touchButton.setAttribute("data-action", "2d");

    const touchIconBox = document.createElement("div");
    touchIconBox.className = "cv-mode-card__icon-box";
    const touchIcon = document.createElement("img");
    touchIcon.src = CULTURAL_ASSETS.MODE_TOUCH_ICON;
    touchIcon.alt = "Modo Táctil";
    touchIconBox.appendChild(touchIcon);

    const touchInfo = document.createElement("div");
    touchInfo.className = "cv-mode-card__info";

    const touchTitle = document.createElement("span");
    touchTitle.className = "cv-mode-card__title";
    touchTitle.textContent = UI_TEXT.WELCOME_TOUCH_TITLE;

    const touchDesc = document.createElement("span");
    touchDesc.className = "cv-mode-card__desc";
    touchDesc.textContent = UI_TEXT.WELCOME_TOUCH_DESC;

    touchInfo.append(touchTitle, touchDesc);
    touchButton.append(touchIconBox, touchInfo);

    touchButton.addEventListener("click", (event) => {
      event.stopPropagation();
      void getSharedVideoController().unlockFromUserGesture();
      this.dispatch(NavigationAction.SELECT_2D);
    });

    buttonStack.append(vrButton, touchButton);

    const perfSwitch = createPerformanceSwitchRow({
      idPrefix: "cv-welcome-perf",
      store: this.performancePreferencesStore,
    });
    this.syncPerformanceSwitch = perfSwitch.sync;

    card.append(title, description, perfSwitch.rowEl, buttonStack);
    element.appendChild(card);

    parent.appendChild(element);
    this.container = element;
  }

  public unmount(): void {
    this.syncPerformanceSwitch = null;
    if (this.container) {
      this.container.remove();
      this.container = null;
    }
  }

  public show(): void {
    this.syncPerformanceSwitch?.();
    if (this.container) {
      this.container.classList.add(UI_CLASSES.SCREEN_ACTIVE);
      this.container.classList.remove(UI_CLASSES.SCREEN_HIDDEN);
    }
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

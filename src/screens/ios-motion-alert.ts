import { MOTION_PERMISSION_STATE } from "../experience/constants";
import { UI_CLASSES, UI_TEXT } from "./constants";

export interface IosMotionAlertOptions {
  readonly onFallbackToTouch: () => void;
}

/**
 * Composable DOM controller for the iOS DeviceOrientation/DeviceMotion permission
 * warning banner shared by `TutorialScreenView` and `ExitModalScreenView`.
 */
export class IosMotionAlertController {
  public readonly element: HTMLDivElement;
  private readonly textEl: HTMLParagraphElement;
  private readonly fallbackBtnEl: HTMLButtonElement;
  private readonly onFallbackClick: (event: Event) => void;

  constructor(options: IosMotionAlertOptions) {
    const alertBox = document.createElement("div");
    alertBox.className = UI_CLASSES.MOTION_ALERT_BOX;
    alertBox.setAttribute("data-motion-permission-alert", "true");
    alertBox.setAttribute("role", "alert");
    alertBox.hidden = true;

    const textEl = document.createElement("p");
    textEl.className = UI_CLASSES.MOTION_ALERT_TEXT;
    textEl.textContent = UI_TEXT.MOTION_PERMISSION_DENIED_DESC;

    const fallbackBtn = document.createElement("button");
    fallbackBtn.type = "button";
    fallbackBtn.className = `${UI_CLASSES.BUTTON_SECONDARY} ${UI_CLASSES.MOTION_ALERT_ACTION}`;
    fallbackBtn.setAttribute("data-action", "motion-fallback-touch");
    fallbackBtn.textContent = UI_TEXT.EXIT_MODAL_BTN_SWITCH_TOUCH;

    this.onFallbackClick = (event: Event) => {
      event.stopPropagation();
      this.hide();
      options.onFallbackToTouch();
    };
    fallbackBtn.addEventListener("click", this.onFallbackClick);

    alertBox.append(textEl, fallbackBtn);
    this.element = alertBox;
    this.textEl = textEl;
    this.fallbackBtnEl = fallbackBtn;
  }

  public show(message: string): void {
    this.textEl.textContent = message;
    this.element.hidden = false;
  }

  public showForPermissionState(state: string): void {
    this.show(
      state === MOTION_PERMISSION_STATE.INSECURE_CONTEXT
        ? UI_TEXT.MOTION_PERMISSION_INSECURE_DESC
        : UI_TEXT.MOTION_PERMISSION_DENIED_DESC,
    );
  }

  public hide(): void {
    this.element.hidden = true;
  }

  public destroy(): void {
    this.fallbackBtnEl.removeEventListener("click", this.onFallbackClick);
  }
}

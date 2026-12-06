import type { AdminThemeStore } from "../admin-theme-store";
import { ADMIN_UI_CLASSES, ADMIN_UI_TEXT } from "../constants";
import { createAdminThemeToggleButton } from "./admin-theme-toggle";

const SVG_NS = "http://www.w3.org/2000/svg";

function createUserIconSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "15");
  svg.setAttribute("height", "15");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");

  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2");
  const circle = document.createElementNS(SVG_NS, "circle");
  circle.setAttribute("cx", "12");
  circle.setAttribute("cy", "7");
  circle.setAttribute("r", "4");
  svg.append(path, circle);
  return svg;
}

export interface AdminHeaderOptions {
  readonly username: string;
  readonly themeStore?: AdminThemeStore;
  readonly onLogout: () => void;
}

export class AdminHeaderWidget {
  private container: HTMLElement | null = null;
  private cleanupThemeToggle: (() => void) | null = null;
  private readonly options: AdminHeaderOptions;

  constructor(options: AdminHeaderOptions) {
    this.options = options;
  }

  public mount(parent: HTMLElement): void {
    if (this.container) {
      return;
    }

    const header = document.createElement("header");
    header.className = ADMIN_UI_CLASSES.HEADER;

    // Left brand group
    const brand = document.createElement("div");
    brand.className = ADMIN_UI_CLASSES.HEADER_BRAND;

    const titleGroup = document.createElement("div");
    titleGroup.className = ADMIN_UI_CLASSES.HEADER_TITLE_GROUP;

    const appTitle = document.createElement("h1");
    appTitle.className = ADMIN_UI_CLASSES.HEADER_APP_TITLE;
    appTitle.textContent = ADMIN_UI_TEXT.HEADER_TITLE;

    const appSubtitle = document.createElement("p");
    appSubtitle.className = ADMIN_UI_CLASSES.HEADER_APP_SUBTITLE;
    appSubtitle.textContent = ADMIN_UI_TEXT.HEADER_SUBTITLE;

    titleGroup.append(appTitle, appSubtitle);
    brand.appendChild(titleGroup);

    // Right session & actions group
    const actions = document.createElement("div");
    actions.className = ADMIN_UI_CLASSES.HEADER_ACTIONS;

    const userBadge = document.createElement("span");
    userBadge.className = ADMIN_UI_CLASSES.HEADER_USER_BADGE;
    const usernameText = document.createElement("span");
    usernameText.textContent = this.options.username;
    userBadge.append(createUserIconSvg(), usernameText);
    actions.appendChild(userBadge);

    if (this.options.themeStore) {
      const themeToggle = createAdminThemeToggleButton(this.options.themeStore);
      this.cleanupThemeToggle = themeToggle.cleanup;
      actions.appendChild(themeToggle.button);
    }

    const logoutBtn = document.createElement("button");
    logoutBtn.type = "button";
    logoutBtn.className = ADMIN_UI_CLASSES.BUTTON_LOGOUT;
    logoutBtn.textContent = ADMIN_UI_TEXT.HEADER_LOGOUT_BTN;
    logoutBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      this.options.onLogout();
    });

    actions.append(logoutBtn);
    header.append(brand, actions);

    parent.appendChild(header);
    this.container = header;
  }

  public unmount(): void {
    this.cleanupThemeToggle?.();
    this.cleanupThemeToggle = null;
    if (this.container) {
      this.container.remove();
      this.container = null;
    }
  }

  public getElement(): HTMLElement | null {
    return this.container;
  }
}

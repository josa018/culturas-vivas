import type { AdminTheme, AdminThemeStore } from "../admin-theme-store";
import { ADMIN_UI_CLASSES, ADMIN_UI_TEXT } from "../constants";

const SVG_NS = "http://www.w3.org/2000/svg";

function createThemeIconSvg(theme: AdminTheme): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");

  if (theme === "dark") {
    // Sun icon indicating switch to light mode
    const circle = document.createElementNS(SVG_NS, "circle");
    circle.setAttribute("cx", "12");
    circle.setAttribute("cy", "12");
    circle.setAttribute("r", "4");
    svg.appendChild(circle);
    for (const [x1, y1, x2, y2] of [
      ["12", "2", "12", "4"],
      ["12", "20", "12", "22"],
      ["4.93", "4.93", "6.34", "6.34"],
      ["17.66", "17.66", "19.07", "19.07"],
      ["2", "12", "4", "12"],
      ["20", "12", "22", "12"],
      ["6.34", "17.66", "4.93", "19.07"],
      ["19.07", "4.93", "17.66", "6.34"],
    ]) {
      const line = document.createElementNS(SVG_NS, "line");
      line.setAttribute("x1", x1);
      line.setAttribute("y1", y1);
      line.setAttribute("x2", x2);
      line.setAttribute("y2", y2);
      svg.appendChild(line);
    }
    return svg;
  }

  // Moon icon indicating switch to dark mode
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", "M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z");
  svg.appendChild(path);
  return svg;
}

export interface AdminHeaderOptions {
  readonly username: string;
  readonly role: string;
  readonly themeStore?: AdminThemeStore;
  readonly onLogout: () => void;
  readonly onReturnToTour?: () => void;
}

export class AdminHeaderWidget {
  private container: HTMLElement | null = null;
  private themeToggleBtn: HTMLButtonElement | null = null;
  private unsubscribeTheme: (() => void) | null = null;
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

    // Left brand group + active operator badge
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

    const roleLabels = ADMIN_UI_TEXT.ROLE_LABELS as Record<string, string>;
    const localizedRole = roleLabels[this.options.role] ?? this.options.role;
    const userBadge = document.createElement("span");
    userBadge.className = ADMIN_UI_CLASSES.HEADER_USER_BADGE;
    userBadge.textContent = `${this.options.username} · ${localizedRole}`;

    brand.append(titleGroup, userBadge);

    // Right actions group
    const actions = document.createElement("div");
    actions.className = ADMIN_UI_CLASSES.HEADER_ACTIONS;

    if (this.options.themeStore) {
      const themeBtn = document.createElement("button");
      themeBtn.type = "button";
      themeBtn.className = ADMIN_UI_CLASSES.THEME_TOGGLE_BTN;
      themeBtn.setAttribute("data-action", "toggle-admin-theme");
      themeBtn.setAttribute("aria-label", ADMIN_UI_TEXT.THEME_TOGGLE_ARIA);
      themeBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        this.options.themeStore?.toggleTheme();
      });
      this.themeToggleBtn = themeBtn;
      this.syncThemeButton(this.options.themeStore.getTheme());
      this.unsubscribeTheme = this.options.themeStore.subscribe((nextTheme) => {
        this.syncThemeButton(nextTheme);
      });
      actions.appendChild(themeBtn);
    }

    if (this.options.onReturnToTour) {
      const exitBtn = document.createElement("button");
      exitBtn.type = "button";
      exitBtn.className = ADMIN_UI_CLASSES.BUTTON_EXIT;
      exitBtn.setAttribute("data-action", "return-to-tour");
      exitBtn.textContent = ADMIN_UI_TEXT.HEADER_EXIT_BTN;
      exitBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        this.options.onReturnToTour?.();
      });
      actions.appendChild(exitBtn);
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
    this.unsubscribeTheme?.();
    this.unsubscribeTheme = null;
    this.themeToggleBtn = null;
    if (this.container) {
      this.container.remove();
      this.container = null;
    }
  }

  public getElement(): HTMLElement | null {
    return this.container;
  }

  private syncThemeButton(theme: AdminTheme): void {
    if (!this.themeToggleBtn) {
      return;
    }
    const label =
      theme === "dark"
        ? ADMIN_UI_TEXT.THEME_TOGGLE_TO_LIGHT
        : ADMIN_UI_TEXT.THEME_TOGGLE_TO_DARK;
    this.themeToggleBtn.setAttribute("aria-pressed", String(theme === "light"));
    this.themeToggleBtn.setAttribute("title", label);
    const labelSpan = document.createElement("span");
    labelSpan.textContent = label;
    this.themeToggleBtn.replaceChildren(createThemeIconSvg(theme), labelSpan);
  }
}

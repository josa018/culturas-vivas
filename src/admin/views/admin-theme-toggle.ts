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

/** Creates an icon-only theme toggle button synced with AdminThemeStore. */
export function createAdminThemeToggleButton(themeStore: AdminThemeStore): {
  readonly button: HTMLButtonElement;
  readonly cleanup: () => void;
} {
  const button = document.createElement("button");
  button.type = "button";
  button.className = ADMIN_UI_CLASSES.THEME_TOGGLE_BTN;
  button.setAttribute("data-action", "toggle-admin-theme");

  const sync = (theme: AdminTheme) => {
    const label =
      theme === "dark"
        ? ADMIN_UI_TEXT.THEME_TOGGLE_TO_LIGHT
        : ADMIN_UI_TEXT.THEME_TOGGLE_TO_DARK;
    button.setAttribute("aria-pressed", String(theme === "light"));
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
    button.replaceChildren(createThemeIconSvg(theme));
  };

  sync(themeStore.getTheme());
  const unsubscribe = themeStore.subscribe(sync);

  button.addEventListener("click", (event) => {
    event.stopPropagation();
    themeStore.toggleTheme();
  });

  return {
    button,
    cleanup: unsubscribe,
  };
}

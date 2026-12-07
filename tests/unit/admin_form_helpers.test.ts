import { afterEach, describe, expect, it, vi } from "vitest";
import { ADMIN_UI_CLASSES } from "../../src/admin/constants";
import {
  createFieldHelpPopover,
  createOverflowMenu,
  createStorageQuotaBar,
} from "../../src/admin/views/admin-form-helpers";

describe("admin-form-helpers", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("toggles popover visibility and aria-expanded on button click and closes on Escape", () => {
    const wrapper = createFieldHelpPopover({
      toggleKey: "room-filter",
      ariaLabel: "Ayuda sobre salas",
      popoverId: "help-room-filter",
      bodyText: "Selecciona una sala cultural.",
    });
    document.body.appendChild(wrapper);

    const btn = wrapper.querySelector("button")!;
    const popover = wrapper.querySelector<HTMLElement>("#help-room-filter")!;

    expect(popover.hidden).toBe(true);
    expect(btn.getAttribute("aria-expanded")).toBe("false");

    btn.click();
    expect(popover.hidden).toBe(false);
    expect(btn.getAttribute("aria-expanded")).toBe("true");

    btn.click();
    expect(popover.hidden).toBe(true);
    expect(btn.getAttribute("aria-expanded")).toBe("false");

    btn.click();
    expect(popover.hidden).toBe(false);
    wrapper.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(popover.hidden).toBe(true);
    expect(btn.getAttribute("aria-expanded")).toBe("false");
  });

  it("createStorageQuotaBar renders quota track and updates label and clamped fill width", () => {
    const { element, update } = createStorageQuotaBar();
    document.body.appendChild(element);

    const label = element.querySelector(`.${ADMIN_UI_CLASSES.MEDIA_QUOTA_LABEL}`)!;
    const track = element.querySelector(`.${ADMIN_UI_CLASSES.MEDIA_QUOTA_TRACK}`)!;
    const fill = element.querySelector<HTMLElement>(`.${ADMIN_UI_CLASSES.MEDIA_QUOTA_FILL}`)!;

    expect(track).toBeTruthy();

    update(5_242_880, 10_485_760);
    expect(label.textContent).toBe("5 MB / 10 MB (50%)");
    expect(fill.style.width).toBe("50%");

    update(20_971_520, 10_485_760);
    expect(fill.style.width).toBe("100%");

    update(100, 0);
    expect(fill.style.width).toBe("0%");
  });

  it("createOverflowMenu registers cleanup that detaches the exact document click listener", () => {
    const addSpy = vi.spyOn(document, "addEventListener");
    const removeSpy = vi.spyOn(document, "removeEventListener");

    let cleanupFn: (() => void) | undefined;
    const menu = createOverflowMenu({
      itemId: "item-1",
      actionAttr: "data-action",
      items: [
        {
          label: "Editar",
          icon: "edit",
          action: "edit",
          onClick: vi.fn(),
        },
      ],
      onCleanup: (fn) => {
        cleanupFn = fn;
      },
    });
    document.body.appendChild(menu);

    const clickRegistration = addSpy.mock.calls.find(
      ([eventName]) => eventName === "click",
    );
    expect(clickRegistration).toBeTruthy();
    expect(cleanupFn).toBeTypeOf("function");

    cleanupFn?.();

    const clickRemoval = removeSpy.mock.calls.find(
      ([eventName, handler]) =>
        eventName === "click" && handler === clickRegistration?.[1],
    );
    expect(clickRemoval).toBeTruthy();
  });
});

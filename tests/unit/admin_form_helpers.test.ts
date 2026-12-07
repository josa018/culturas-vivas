import { afterEach, describe, expect, it } from "vitest";
import { createFieldHelpPopover } from "../../src/admin/views/admin-form-helpers";

describe("admin-form-helpers field help popover", () => {
  afterEach(() => {
    document.body.innerHTML = "";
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
});

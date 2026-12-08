import { ADMIN_UI_CLASSES, ADMIN_UI_TEXT } from "../constants";

const SVG_NS = "http://www.w3.org/2000/svg";
const MENU_EDGE_MARGIN_PX = 12;
const MENU_OFFSET_PX = 6;
const DEFAULT_MENU_WIDTH_PX = 170;
const DEFAULT_MENU_HEIGHT_PX = 148;

export type ActionSvgKind =
  | "up"
  | "down"
  | "dots"
  | "edit"
  | "download"
  | "trash"
  | "key"
  | "power";

export interface OverflowMenuItem {
  readonly label: string;
  readonly icon: ActionSvgKind;
  readonly action: string;
  readonly danger?: boolean;
  readonly disabled?: boolean;
  readonly title?: string;
  readonly onClick: () => void;
}

export interface OverflowMenuOptions {
  readonly itemId: string;
  readonly actionAttr: string;
  readonly idAttr?: string;
  readonly items: readonly OverflowMenuItem[];
  readonly onCleanup?: (cleanup: () => void) => void;
}

export interface ItemActionMenuOptions {
  readonly itemId: string;
  readonly isFirst: boolean;
  readonly isLast: boolean;
  readonly isConfirmingDelete: boolean;
  readonly actionAttr: string;
  readonly idAttr?: string;
  readonly onMoveUp: () => void;
  readonly onMoveDown: () => void;
  readonly onEdit: () => void;
  readonly onDownload: () => void;
  readonly deletePromptText: string;
  readonly onRequestDelete: () => void;
  readonly onConfirmDelete: () => void;
  readonly onCancelDelete: () => void;
  readonly onCleanup?: (cleanup: () => void) => void;
}

export interface InlineDeleteControlsOptions {
  readonly itemId: string;
  readonly isConfirming: boolean;
  readonly actionAttr: string;
  readonly idAttr?: string;
  readonly promptText: string;
  readonly deleteLabel: string;
  readonly confirmLabel: string;
  readonly cancelLabel: string;
  readonly onRequestConfirm: () => void;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

export function createInlineDeleteControls(
  options: InlineDeleteControlsOptions,
): HTMLElement {
  if (!options.isConfirming) {
    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = ADMIN_UI_CLASSES.BUTTON_DANGER;
    deleteBtn.textContent = options.deleteLabel;
    deleteBtn.setAttribute(options.actionAttr, "delete");
    if (options.idAttr) {
      deleteBtn.setAttribute(options.idAttr, options.itemId);
    }
    deleteBtn.addEventListener("click", options.onRequestConfirm);
    return deleteBtn;
  }

  const confirmGroup = document.createElement("div");
  confirmGroup.className = ADMIN_UI_CLASSES.DELETE_CONFIRM_GROUP;

  const prompt = document.createElement("span");
  prompt.textContent = options.promptText;

  const confirmBtn = document.createElement("button");
  confirmBtn.type = "button";
  confirmBtn.className = ADMIN_UI_CLASSES.BUTTON_DANGER;
  confirmBtn.textContent = options.confirmLabel;
  confirmBtn.setAttribute(options.actionAttr, "confirm-delete");
  if (options.idAttr) {
    confirmBtn.setAttribute(options.idAttr, options.itemId);
  }
  confirmBtn.addEventListener("click", options.onConfirm);

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = ADMIN_UI_CLASSES.BUTTON_INLINE;
  cancelBtn.textContent = options.cancelLabel;
  cancelBtn.setAttribute(options.actionAttr, "cancel-delete");
  if (options.idAttr) {
    cancelBtn.setAttribute(options.idAttr, options.itemId);
  }
  cancelBtn.addEventListener("click", options.onCancel);

  confirmGroup.append(prompt, confirmBtn, cancelBtn);
  return confirmGroup;
}

function createActionSvg(kind: ActionSvgKind): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");

  const addPath = (d: string) => {
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    svg.appendChild(p);
  };
  const addCircle = (cx: string, cy: string) => {
    const c = document.createElementNS(SVG_NS, "circle");
    c.setAttribute("cx", cx);
    c.setAttribute("cy", cy);
    c.setAttribute("r", "1.5");
    c.setAttribute("fill", "currentColor");
    c.setAttribute("stroke", "none");
    svg.appendChild(c);
  };

  switch (kind) {
    case "up":
      addPath("M18 15l-6-6-6 6");
      break;
    case "down":
      addPath("M6 9l6 6 6-6");
      break;
    case "dots":
      addCircle("5", "12");
      addCircle("12", "12");
      addCircle("19", "12");
      break;
    case "edit":
      addPath("M12 20h9");
      addPath("M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z");
      break;
    case "download":
      addPath("M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4");
      addPath("M7 10l5 5 5-5");
      addPath("M12 15V3");
      break;
    case "trash":
      addPath("M3 6h18");
      addPath("M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6");
      addPath("M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2");
      break;
    case "key":
      addCircle("7.5", "15.5");
      addPath("m21 2-9.6 9.6");
      addPath("m15.5 7.5 3 3L22 7l-3-3");
      break;
    case "power":
      addPath("M18.36 6.64a9 9 0 1 1-12.73 0");
      addPath("M12 2v10");
      break;
  }
  return svg;
}

let activeItemMenuCloser: (() => void) | null = null;

function positionActionMenu(
  triggerBtn: HTMLElement,
  menuList: HTMLElement,
): void {
  menuList.classList.remove(
    ADMIN_UI_CLASSES.ACTION_MENU_LIST_UP,
    ADMIN_UI_CLASSES.ACTION_MENU_LIST_ALIGN_LEFT,
    ADMIN_UI_CLASSES.ACTION_MENU_LIST_ALIGN_RIGHT,
  );

  if (typeof window === "undefined") {
    return;
  }

  const viewportW =
    window.innerWidth || document.documentElement?.clientWidth || 1024;
  const viewportH =
    window.innerHeight || document.documentElement?.clientHeight || 768;
  const triggerRect = triggerBtn.getBoundingClientRect();
  const menuRect = menuList.getBoundingClientRect();
  const menuHeight =
    menuRect.height > 0 ? menuRect.height : DEFAULT_MENU_HEIGHT_PX;
  const menuWidth = menuRect.width > 0 ? menuRect.width : DEFAULT_MENU_WIDTH_PX;

  const spaceBelow = viewportH - triggerRect.bottom;
  const spaceAbove = triggerRect.top;
  if (
    spaceBelow < menuHeight + MENU_OFFSET_PX + MENU_EDGE_MARGIN_PX &&
    spaceAbove > spaceBelow
  ) {
    menuList.classList.add(ADMIN_UI_CLASSES.ACTION_MENU_LIST_UP);
  }

  if (
    menuRect.left < MENU_EDGE_MARGIN_PX &&
    triggerRect.left + menuWidth <= viewportW - MENU_EDGE_MARGIN_PX
  ) {
    menuList.classList.add(ADMIN_UI_CLASSES.ACTION_MENU_LIST_ALIGN_LEFT);
  } else if (
    menuRect.right > viewportW - MENU_EDGE_MARGIN_PX &&
    triggerRect.right - menuWidth >= MENU_EDGE_MARGIN_PX
  ) {
    menuList.classList.add(ADMIN_UI_CLASSES.ACTION_MENU_LIST_ALIGN_RIGHT);
  }
}

/**
 * Builds a `⋯` overflow menu popover with keyboard Escape and click-outside dismissal.
 */
export function createOverflowMenu(options: OverflowMenuOptions): HTMLElement {
  const menuWrapper = document.createElement("div");
  menuWrapper.className = ADMIN_UI_CLASSES.ACTION_MENU_WRAPPER;

  const applyIdAttr = (el: HTMLElement, action: string) => {
    el.setAttribute(options.actionAttr, action);
    if (options.idAttr) {
      el.setAttribute(options.idAttr, options.itemId);
    }
  };

  const triggerBtn = document.createElement("button");
  triggerBtn.type = "button";
  triggerBtn.className = ADMIN_UI_CLASSES.ACTION_MENU_TRIGGER;
  triggerBtn.title = ADMIN_UI_TEXT.MEDIA_MORE_ACTIONS_ARIA;
  triggerBtn.setAttribute("aria-label", ADMIN_UI_TEXT.MEDIA_MORE_ACTIONS_ARIA);
  triggerBtn.setAttribute("aria-haspopup", "menu");
  triggerBtn.setAttribute("aria-expanded", "false");
  applyIdAttr(triggerBtn, "more-actions");
  triggerBtn.appendChild(createActionSvg("dots"));

  const menuList = document.createElement("div");
  menuList.className = ADMIN_UI_CLASSES.ACTION_MENU_LIST;
  menuList.setAttribute("role", "menu");
  menuList.hidden = true;

  let isOpen = false;
  const closeMenu = () => {
    if (!isOpen) {
      return;
    }
    isOpen = false;
    menuList.hidden = true;
    triggerBtn.setAttribute("aria-expanded", "false");
    if (activeItemMenuCloser === closeMenu) {
      activeItemMenuCloser = null;
    }
  };

  const openMenu = () => {
    if (activeItemMenuCloser && activeItemMenuCloser !== closeMenu) {
      activeItemMenuCloser();
    }
    isOpen = true;
    menuList.hidden = false;
    positionActionMenu(triggerBtn, menuList);
    triggerBtn.setAttribute("aria-expanded", "true");
    activeItemMenuCloser = closeMenu;
  };

  triggerBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    if (isOpen) {
      closeMenu();
    } else {
      openMenu();
    }
  });

  menuWrapper.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && isOpen) {
      closeMenu();
      triggerBtn.focus();
    }
  });

  for (const item of options.items) {
    const itemBtn = document.createElement("button");
    itemBtn.type = "button";
    itemBtn.className = item.danger
      ? `${ADMIN_UI_CLASSES.ACTION_MENU_ITEM} ${ADMIN_UI_CLASSES.ACTION_MENU_ITEM_DANGER}`
      : ADMIN_UI_CLASSES.ACTION_MENU_ITEM;
    itemBtn.setAttribute("role", "menuitem");
    if (item.disabled) {
      itemBtn.disabled = true;
    }
    if (item.title) {
      itemBtn.title = item.title;
    }
    applyIdAttr(itemBtn, item.action);
    const span = document.createElement("span");
    span.textContent = item.label;
    itemBtn.append(createActionSvg(item.icon), span);
    itemBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      closeMenu();
      item.onClick();
    });
    menuList.appendChild(itemBtn);
  }

  if (typeof document !== "undefined") {
    const onDocumentClick = (event: Event) => {
      if (!isOpen) {
        return;
      }
      const target = event.target as Node | null;
      if (target && menuWrapper.contains(target)) {
        return;
      }
      closeMenu();
    };
    document.addEventListener("click", onDocumentClick);
    options.onCleanup?.(() => {
      closeMenu();
      document.removeEventListener("click", onDocumentClick);
    });
  } else {
    options.onCleanup?.(closeMenu);
  }

  menuWrapper.append(triggerBtn, menuList);
  return menuWrapper;
}

/**
 * Builds compact `↑`/`↓` reorder controls alongside a `⋯` overflow menu
 * containing Edit, Download, and Delete (which transitions to inline confirm/cancel).
 */
export function createItemActionMenu(
  options: ItemActionMenuOptions,
): HTMLElement {
  const container = document.createElement("div");
  container.className = ADMIN_UI_CLASSES.MEDIA_ITEM_ACTIONS;

  if (options.isConfirmingDelete) {
    const confirmControls = createInlineDeleteControls({
      itemId: options.itemId,
      isConfirming: true,
      actionAttr: options.actionAttr,
      idAttr: options.idAttr,
      promptText: options.deletePromptText,
      deleteLabel: ADMIN_UI_TEXT.MEDIA_DELETE_BTN,
      confirmLabel: ADMIN_UI_TEXT.MEDIA_DELETE_CONFIRM_BTN,
      cancelLabel: ADMIN_UI_TEXT.MEDIA_CANCEL_BTN,
      onRequestConfirm: options.onRequestDelete,
      onConfirm: options.onConfirmDelete,
      onCancel: options.onCancelDelete,
    });
    container.appendChild(confirmControls);
    return container;
  }

  const applyIdAttr = (el: HTMLElement, action: string) => {
    el.setAttribute(options.actionAttr, action);
    if (options.idAttr) {
      el.setAttribute(options.idAttr, options.itemId);
    }
  };

  const upBtn = document.createElement("button");
  upBtn.type = "button";
  upBtn.className = ADMIN_UI_CLASSES.REORDER_ICON_BTN;
  upBtn.disabled = options.isFirst;
  upBtn.title = ADMIN_UI_TEXT.MEDIA_MOVE_UP_ARIA;
  upBtn.setAttribute("aria-label", ADMIN_UI_TEXT.MEDIA_MOVE_UP_ARIA);
  applyIdAttr(upBtn, "move-up");
  upBtn.appendChild(createActionSvg("up"));
  upBtn.addEventListener("click", options.onMoveUp);

  const downBtn = document.createElement("button");
  downBtn.type = "button";
  downBtn.className = ADMIN_UI_CLASSES.REORDER_ICON_BTN;
  downBtn.disabled = options.isLast;
  downBtn.title = ADMIN_UI_TEXT.MEDIA_MOVE_DOWN_ARIA;
  downBtn.setAttribute("aria-label", ADMIN_UI_TEXT.MEDIA_MOVE_DOWN_ARIA);
  applyIdAttr(downBtn, "move-down");
  downBtn.appendChild(createActionSvg("down"));
  downBtn.addEventListener("click", options.onMoveDown);

  const overflowMenu = createOverflowMenu({
    itemId: options.itemId,
    actionAttr: options.actionAttr,
    idAttr: options.idAttr,
    onCleanup: options.onCleanup,
    items: [
      {
        label: ADMIN_UI_TEXT.MEDIA_EDIT_BTN,
        icon: "edit",
        action: "edit",
        onClick: options.onEdit,
      },
      {
        label: ADMIN_UI_TEXT.MEDIA_DOWNLOAD_BTN,
        icon: "download",
        action: "download",
        onClick: options.onDownload,
      },
      {
        label: ADMIN_UI_TEXT.MEDIA_DELETE_BTN,
        icon: "trash",
        action: "delete",
        danger: true,
        onClick: options.onRequestDelete,
      },
    ],
  });

  container.append(upBtn, downBtn, overflowMenu);
  return container;
}

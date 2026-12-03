import type { UploadProgressState } from "../admin-http-client";
import { ADMIN_UI_CLASSES, ADMIN_UI_TEXT } from "../constants";

const SVG_NS = "http://www.w3.org/2000/svg";
const BYTES_PER_KIB = 1024;
const BYTES_PER_MIB = 1_048_576;
const MENU_EDGE_MARGIN_PX = 12;
const MENU_OFFSET_PX = 6;
const DEFAULT_MENU_WIDTH_PX = 170;
const DEFAULT_MENU_HEIGHT_PX = 148;

export interface FieldHelpOptions {
  readonly toggleKey: string;
  readonly popoverId: string;
  readonly ariaLabel: string;
  readonly bodyText: string;
}

export interface LabeledFieldOptions {
  readonly id: string;
  readonly labelText: string;
  readonly control: HTMLElement;
  readonly controlTargetForId?: HTMLElement;
  readonly hintText?: string;
  readonly fullWidth?: boolean;
  readonly help?: FieldHelpOptions;
}

export interface ModernFileInputOptions {
  readonly id: string;
  readonly accept: string;
  readonly dataAttrName: string;
  readonly dataAttrValue: string;
  readonly form?: HTMLFormElement;
  readonly buttonLabel?: string;
  readonly emptyLabel?: string;
}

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

export interface CounterFieldOptions {
  readonly id: string;
  readonly labelText: string;
  readonly input: HTMLInputElement;
  readonly counterAttrName: string;
  readonly counterAttrValue: string;
  readonly maxLength: number;
  readonly fullWidth?: boolean;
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

export interface FormSectionGroupOptions {
  readonly key: string;
  readonly legendText: string;
  readonly children: readonly HTMLElement[];
}

export interface ListContextHeaderOptions {
  readonly attrName: string;
  readonly trailingControl?: HTMLElement;
}

export function createFormSectionGroup(
  options: FormSectionGroupOptions,
): HTMLFieldSetElement {
  const fieldset = document.createElement("fieldset");
  fieldset.className = `${ADMIN_UI_CLASSES.FORM_SECTION} ${ADMIN_UI_CLASSES.MEDIA_FORM_FULL}`;
  fieldset.setAttribute("data-form-group", options.key);

  const legend = document.createElement("legend");
  legend.className = ADMIN_UI_CLASSES.FORM_SECTION_LEGEND;
  legend.textContent = options.legendText;

  fieldset.append(legend, ...options.children);
  return fieldset;
}

export function createListContextHeader(options: ListContextHeaderOptions): {
  header: HTMLElement;
  setContext: (titleText: string, countText: string) => void;
} {
  const header = document.createElement("div");
  header.className = ADMIN_UI_CLASSES.LIST_CONTEXT_HEADER;
  header.setAttribute(options.attrName, "true");

  const titleGroup = document.createElement("div");
  titleGroup.className = ADMIN_UI_CLASSES.CARD_TITLE_GROUP;

  const titleEl = document.createElement("h3");
  titleEl.className = ADMIN_UI_CLASSES.LIST_CONTEXT_TITLE;

  const countEl = document.createElement("span");
  countEl.className = ADMIN_UI_CLASSES.LIST_CONTEXT_COUNT;

  titleGroup.append(titleEl, countEl);
  header.appendChild(titleGroup);

  if (options.trailingControl) {
    header.appendChild(options.trailingControl);
  }

  return {
    header,
    setContext: (titleText: string, countText: string) => {
      titleEl.textContent = titleText;
      countEl.textContent = countText;
    },
  };
}

export interface ListPaginationBarOptions {
  readonly attrName: string;
  readonly ariaLabel: string;
  readonly onPrev: () => void;
  readonly onNext: () => void;
}

export function paginateSlice<T>(
  items: readonly T[],
  requestedPage: number,
  pageSize: number,
): {
  readonly page: number;
  readonly totalPages: number;
  readonly startIndex: number;
  readonly pageItems: readonly T[];
} {
  const safePageSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(items.length / safePageSize));
  const page = Math.min(totalPages, Math.max(1, requestedPage));
  const startIndex = (page - 1) * safePageSize;
  return {
    page,
    totalPages,
    startIndex,
    pageItems: items.slice(startIndex, startIndex + safePageSize),
  };
}

export function createListPaginationBar(options: ListPaginationBarOptions): {
  readonly bar: HTMLElement;
  readonly sync: (page: number, totalPages: number) => void;
} {
  const bar = document.createElement("nav");
  bar.className = ADMIN_UI_CLASSES.SURVEY_PAGINATION;
  bar.setAttribute(options.attrName, "true");
  bar.setAttribute("aria-label", options.ariaLabel);
  bar.hidden = true;

  const prevBtn = document.createElement("button");
  prevBtn.type = "button";
  prevBtn.className = ADMIN_UI_CLASSES.SURVEY_PAGE_BTN;
  prevBtn.textContent = ADMIN_UI_TEXT.SURVEY_PAGE_PREV;
  prevBtn.setAttribute("data-list-page", "prev");
  prevBtn.addEventListener("click", options.onPrev);

  const summary = document.createElement("span");
  summary.className = ADMIN_UI_CLASSES.SURVEY_PAGE_INFO;
  summary.setAttribute("data-list-page", "summary");

  const nextBtn = document.createElement("button");
  nextBtn.type = "button";
  nextBtn.className = ADMIN_UI_CLASSES.SURVEY_PAGE_BTN;
  nextBtn.textContent = ADMIN_UI_TEXT.SURVEY_PAGE_NEXT;
  nextBtn.setAttribute("data-list-page", "next");
  nextBtn.addEventListener("click", options.onNext);

  bar.append(prevBtn, summary, nextBtn);

  const sync = (page: number, totalPages: number) => {
    const show = totalPages > 1;
    bar.hidden = !show;
    prevBtn.disabled = page <= 1;
    nextBtn.disabled = page >= totalPages;
    summary.textContent = `${ADMIN_UI_TEXT.SURVEY_PAGE_PREFIX}${page}${ADMIN_UI_TEXT.SURVEY_PAGE_OF}${totalPages}`;
  };

  return { bar, sync };
}

const SKELETON_PLACEHOLDER_COUNT = 3;

export function createListLoadingSkeleton(
  kind: "media" | "audio",
  labelText: string,
): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.className = ADMIN_UI_CLASSES.LIST_LOADING;
  wrapper.setAttribute("role", "status");
  wrapper.setAttribute("aria-busy", "true");
  wrapper.setAttribute("data-list-loading", kind);

  const label = document.createElement("span");
  label.className = ADMIN_UI_CLASSES.LIST_LOADING_LABEL;
  label.textContent = labelText;
  wrapper.appendChild(label);

  for (let i = 0; i < SKELETON_PLACEHOLDER_COUNT; i += 1) {
    const row = document.createElement("div");
    row.className = ADMIN_UI_CLASSES.LIST_SKELETON_ROW;
    row.setAttribute("aria-hidden", "true");

    const thumb = document.createElement("div");
    thumb.className = ADMIN_UI_CLASSES.LIST_SKELETON_THUMB;

    const lines = document.createElement("div");
    lines.className = ADMIN_UI_CLASSES.LIST_SKELETON_LINES;

    const linePrimary = document.createElement("div");
    linePrimary.className = ADMIN_UI_CLASSES.LIST_SKELETON_LINE;
    const lineSecondary = document.createElement("div");
    lineSecondary.className = `${ADMIN_UI_CLASSES.LIST_SKELETON_LINE} ${ADMIN_UI_CLASSES.LIST_SKELETON_LINE}--short`;

    lines.append(linePrimary, lineSecondary);
    row.append(thumb, lines);
    wrapper.appendChild(row);
  }

  return wrapper;
}

export function createFieldHelpPopover(
  options: FieldHelpOptions,
): HTMLElement {
  const wrapper = document.createElement("span");
  wrapper.className = ADMIN_UI_CLASSES.FIELD_HELP_WRAPPER;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = ADMIN_UI_CLASSES.FIELD_HELP_BTN;
  btn.textContent = "?";
  btn.setAttribute("data-help-toggle", options.toggleKey);
  btn.setAttribute("aria-label", options.ariaLabel);
  btn.setAttribute("aria-describedby", options.popoverId);
  btn.setAttribute("aria-expanded", "false");

  const popover = document.createElement("div");
  popover.id = options.popoverId;
  popover.className = ADMIN_UI_CLASSES.FIELD_HELP_POPOVER;
  popover.setAttribute("role", "tooltip");
  popover.setAttribute("data-help-popover", options.toggleKey);
  popover.hidden = true;
  popover.textContent = options.bodyText;

  const setOpen = (open: boolean) => {
    popover.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    wrapper.classList.toggle(ADMIN_UI_CLASSES.FIELD_HELP_OPEN, open);
  };

  btn.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    setOpen(popover.hidden);
  });

  wrapper.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !popover.hidden) {
      setOpen(false);
      btn.focus();
    }
  });

  wrapper.append(btn, popover);
  return wrapper;
}

export function createLabeledField(options: LabeledFieldOptions): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.className = options.fullWidth
    ? `cv-admin-media-field ${ADMIN_UI_CLASSES.MEDIA_FORM_FULL}`
    : "cv-admin-media-field";

  const label = document.createElement("label");
  label.className = ADMIN_UI_CLASSES.MEDIA_FIELD_LABEL;
  label.htmlFor = options.id;
  label.textContent = options.labelText;

  (options.controlTargetForId ?? options.control).id = options.id;

  if (options.help) {
    const labelRow = document.createElement("div");
    labelRow.className = ADMIN_UI_CLASSES.MEDIA_FIELD_LABEL_ROW;
    labelRow.append(label, createFieldHelpPopover(options.help));
    wrapper.append(labelRow, options.control);
  } else {
    wrapper.append(label, options.control);
  }

  if (options.hintText) {
    const hint = document.createElement("span");
    hint.className = ADMIN_UI_CLASSES.MEDIA_FIELD_HINT;
    hint.textContent = options.hintText;
    wrapper.appendChild(hint);
  }

  return wrapper;
}

export function createCounterField(options: CounterFieldOptions): {
  wrapper: HTMLElement;
  syncCounter: () => void;
} {
  options.input.maxLength = options.maxLength;

  const wrapper = createLabeledField({
    id: options.id,
    labelText: options.labelText,
    control: options.input,
    fullWidth: options.fullWidth,
  });

  const counter = document.createElement("span");
  counter.className = ADMIN_UI_CLASSES.MEDIA_FIELD_COUNTER;
  counter.setAttribute(options.counterAttrName, options.counterAttrValue);

  const syncCounter = () => {
    counter.textContent = `${options.input.value.length} / ${options.maxLength}`;
  };
  syncCounter();

  options.input.addEventListener("input", syncCounter);
  wrapper.appendChild(counter);
  return { wrapper, syncCounter };
}

export function createTechnicalHintDetails(
  summaryText: string,
  bodyText: string,
): HTMLDetailsElement {
  const details = document.createElement("details");
  details.className = `${ADMIN_UI_CLASSES.TECH_HINT_DETAILS} ${ADMIN_UI_CLASSES.MEDIA_FORM_FULL}`;

  const summary = document.createElement("summary");
  summary.className = ADMIN_UI_CLASSES.TECH_HINT_SUMMARY;
  summary.textContent = summaryText;

  const body = document.createElement("p");
  body.textContent = bodyText;

  details.append(summary, body);
  return details;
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

export interface StatusBannersOptions {
  readonly onDismissError?: () => void;
  readonly onDismissSuccess?: () => void;
}

function createFeedbackIconSvg(kind: "error" | "success" | "close"): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", kind === "close" ? "16" : "18");
  svg.setAttribute("height", kind === "close" ? "16" : "18");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add(ADMIN_UI_CLASSES.TOAST_ICON);

  const addPath = (d: string) => {
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    svg.appendChild(p);
  };

  if (kind === "success") {
    addPath("M22 11.08V12a10 10 0 1 1-5.93-9.14");
    addPath("M22 4 12 14.01l-3-3");
  } else if (kind === "error") {
    const circle = document.createElementNS(SVG_NS, "circle");
    circle.setAttribute("cx", "12");
    circle.setAttribute("cy", "12");
    circle.setAttribute("r", "10");
    svg.appendChild(circle);
    addPath("M12 8v4");
    addPath("M12 16h.01");
  } else {
    addPath("M18 6 6 18");
    addPath("m6 6 12 12");
  }
  return svg;
}

function buildToastCard(
  kind: "error" | "success",
  onDismiss?: () => void,
): {
  card: HTMLElement;
  messageEl: HTMLSpanElement;
  setMessage: (text: string | null) => void;
} {
  const card = document.createElement("div");
  const isError = kind === "error";
  const hiddenClass = isError
    ? ADMIN_UI_CLASSES.ERROR_HIDDEN
    : ADMIN_UI_CLASSES.SUCCESS_HIDDEN;
  card.className = isError
    ? `${ADMIN_UI_CLASSES.TOAST_CARD} ${ADMIN_UI_CLASSES.TOAST_ERROR} ${ADMIN_UI_CLASSES.ERROR_CONTAINER} ${ADMIN_UI_CLASSES.ERROR_TEXT} ${hiddenClass}`
    : `${ADMIN_UI_CLASSES.TOAST_CARD} ${ADMIN_UI_CLASSES.TOAST_SUCCESS} ${ADMIN_UI_CLASSES.SUCCESS_CONTAINER} ${ADMIN_UI_CLASSES.SUCCESS_TEXT} ${hiddenClass}`;
  card.setAttribute("role", isError ? "alert" : "status");
  card.hidden = true;

  const messageEl = document.createElement("span");
  messageEl.className = ADMIN_UI_CLASSES.TOAST_CONTENT;

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = ADMIN_UI_CLASSES.TOAST_CLOSE_BTN;
  closeBtn.setAttribute("aria-label", ADMIN_UI_TEXT.TOAST_DISMISS_ARIA);
  closeBtn.title = ADMIN_UI_TEXT.TOAST_DISMISS_ARIA;
  closeBtn.appendChild(createFeedbackIconSvg("close"));

  const setMessage = (text: string | null) => {
    if (text) {
      messageEl.textContent = text;
      card.hidden = false;
      card.classList.remove(hiddenClass);
    } else {
      messageEl.textContent = "";
      card.hidden = true;
      card.classList.add(hiddenClass);
    }
  };

  closeBtn.addEventListener("click", () => {
    setMessage(null);
    onDismiss?.();
  });

  card.append(createFeedbackIconSvg(kind), messageEl, closeBtn);
  return { card, messageEl, setMessage };
}

/**
 * Creates a viewport-fixed toast notification dock for async action errors and confirmations.
 */
export function createStatusBanners(options: StatusBannersOptions = {}): {
  toastRegion: HTMLElement;
  errorBanner: HTMLElement;
  successBanner: HTMLElement;
  syncBanners: (error: string | null, successMessage: string | null) => void;
} {
  const toastRegion = document.createElement("div");
  toastRegion.className = ADMIN_UI_CLASSES.TOAST_REGION;
  toastRegion.setAttribute("data-toast-region", "true");
  toastRegion.setAttribute("aria-live", "polite");
  toastRegion.hidden = true;

  const errorToast = buildToastCard("error", () => {
    toastRegion.hidden = successToast.card.classList.contains(
      ADMIN_UI_CLASSES.SUCCESS_HIDDEN,
    );
    options.onDismissError?.();
  });
  const successToast = buildToastCard("success", () => {
    toastRegion.hidden = errorToast.card.classList.contains(
      ADMIN_UI_CLASSES.ERROR_HIDDEN,
    );
    options.onDismissSuccess?.();
  });

  toastRegion.append(errorToast.card, successToast.card);

  const syncBanners = (
    error: string | null,
    successMessage: string | null,
  ) => {
    errorToast.setMessage(error);
    successToast.setMessage(error ? null : successMessage);
    toastRegion.hidden = !error && !successMessage;
  };

  return {
    toastRegion,
    errorBanner: errorToast.card,
    successBanner: successToast.card,
    syncBanners,
  };
}

/**
 * Creates an inline validation error message placed right beside form or drawer controls.
 */
export function createInlineErrorBanner(): {
  element: HTMLElement;
  setError: (message: string | null) => void;
} {
  const element = document.createElement("p");
  element.className = `${ADMIN_UI_CLASSES.INLINE_ERROR} ${ADMIN_UI_CLASSES.ERROR_CONTAINER} ${ADMIN_UI_CLASSES.ERROR_TEXT} ${ADMIN_UI_CLASSES.ERROR_HIDDEN}`;
  element.setAttribute("role", "alert");
  element.setAttribute("data-inline-error", "true");

  const setError = (message: string | null) => {
    if (message) {
      element.textContent = message;
      element.classList.remove(ADMIN_UI_CLASSES.ERROR_HIDDEN);
    } else {
      element.textContent = "";
      element.classList.add(ADMIN_UI_CLASSES.ERROR_HIDDEN);
    }
  };

  return { element, setError };
}

/**
 * Creates a compact section heading row spanning an inline card editor drawer.
 */
export function createInlineEditHeader(headingText: string): HTMLElement {
  const header = document.createElement("div");
  header.className = `${ADMIN_UI_CLASSES.MEDIA_EDIT_HEADER} ${ADMIN_UI_CLASSES.MEDIA_FORM_FULL}`;

  const title = document.createElement("span");
  title.className = ADMIN_UI_CLASSES.MEDIA_EDIT_TITLE;
  title.textContent = headingText;

  header.appendChild(title);
  return header;
}

export function createUploadProgressBar(kind: "media" | "audio"): {
  container: HTMLElement;
  syncProgress: (progress: UploadProgressState | null) => void;
} {
  const container = document.createElement("div");
  container.className = `${ADMIN_UI_CLASSES.UPLOAD_PROGRESS} ${ADMIN_UI_CLASSES.MEDIA_FORM_FULL}`;
  container.setAttribute("role", "progressbar");
  container.setAttribute("aria-valuemin", "0");
  container.setAttribute("aria-valuemax", "100");
  container.setAttribute("aria-valuenow", "0");
  container.setAttribute("data-upload-progress", kind);
  container.hidden = true;

  const header = document.createElement("div");
  header.className = ADMIN_UI_CLASSES.UPLOAD_PROGRESS_HEADER;
  const stageSpan = document.createElement("span");
  const percentSpan = document.createElement("span");
  header.append(stageSpan, percentSpan);

  const track = document.createElement("div");
  track.className = ADMIN_UI_CLASSES.UPLOAD_PROGRESS_TRACK;
  const fill = document.createElement("div");
  fill.className = ADMIN_UI_CLASSES.UPLOAD_PROGRESS_FILL;
  fill.style.width = "0%";
  track.appendChild(fill);

  container.append(header, track);

  const syncProgress = (progress: UploadProgressState | null) => {
    if (!progress) {
      container.hidden = true;
      container.setAttribute("aria-valuenow", "0");
      stageSpan.textContent = "";
      percentSpan.textContent = "";
      fill.style.width = "0%";
      return;
    }
    const clamped = Math.min(100, Math.max(0, Math.round(progress.percent)));
    container.hidden = false;
    container.setAttribute("aria-valuenow", String(clamped));
    stageSpan.textContent = progress.stageLabel;
    percentSpan.textContent = `${clamped}%`;
    fill.style.width = `${clamped}%`;
  };

  return { container, syncProgress };
}

function createUploadIconSvg(): SVGSVGElement {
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
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    svg.appendChild(path);
  };
  addPath("M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4");
  addPath("M17 8l-5-5-5 5");
  addPath("M12 3v12");
  return svg;
}

function formatFileSizeLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "";
  }
  if (bytes >= BYTES_PER_MIB) {
    return ` (${(bytes / BYTES_PER_MIB).toFixed(1)} MB)`;
  }
  return ` (${Math.max(1, Math.round(bytes / BYTES_PER_KIB))} KB)`;
}

export interface CompactActionFileButtonOptions {
  readonly id: string;
  readonly accept: string;
  readonly buttonLabel: string;
  readonly dataAttrName: string;
  readonly dataAttrValue: string;
  readonly disabled?: boolean;
  readonly onSelect: (file: File) => void;
}

export function createCompactActionFileButton(
  options: CompactActionFileButtonOptions,
): { wrapper: HTMLElement; input: HTMLInputElement; button: HTMLButtonElement } {
  const wrapper = document.createElement("div");
  wrapper.className = ADMIN_UI_CLASSES.ACTION_MENU_WRAPPER;

  const input = document.createElement("input");
  input.type = "file";
  input.id = options.id;
  input.accept = options.accept;
  input.className = ADMIN_UI_CLASSES.FILE_PICKER_INPUT;
  input.disabled = Boolean(options.disabled);
  input.setAttribute(options.dataAttrName, options.dataAttrValue);

  const button = document.createElement("button");
  button.type = "button";
  button.className = `${ADMIN_UI_CLASSES.FILE_PICKER_BTN} ${ADMIN_UI_CLASSES.PORTAL_COVER_ACTION_BTN}`;
  button.disabled = Boolean(options.disabled);
  const labelSpan = document.createElement("span");
  labelSpan.textContent = options.buttonLabel;
  button.append(createUploadIconSvg(), labelSpan);

  button.addEventListener("click", (event) => {
    event.preventDefault();
    input.click();
  });

  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    options.onSelect(file);
    input.value = "";
  });

  wrapper.append(input, button);
  return { wrapper, input, button };
}

export function createModernFileInput(options: ModernFileInputOptions): {
  wrapper: HTMLElement;
  input: HTMLInputElement;
  syncFileName: () => void;
} {
  const emptyText = options.emptyLabel ?? ADMIN_UI_TEXT.FILE_PICKER_EMPTY;
  const buttonText = options.buttonLabel ?? ADMIN_UI_TEXT.FILE_PICKER_SELECT_BTN;

  const wrapper = document.createElement("div");
  wrapper.className = ADMIN_UI_CLASSES.FILE_PICKER;

  const input = document.createElement("input");
  input.type = "file";
  input.id = options.id;
  input.accept = options.accept;
  input.className = ADMIN_UI_CLASSES.FILE_PICKER_INPUT;
  input.setAttribute(options.dataAttrName, options.dataAttrValue);

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = ADMIN_UI_CLASSES.FILE_PICKER_BTN;
  const labelSpan = document.createElement("span");
  labelSpan.textContent = buttonText;
  btn.append(createUploadIconSvg(), labelSpan);

  const fileNameSpan = document.createElement("span");
  fileNameSpan.className = ADMIN_UI_CLASSES.FILE_PICKER_NAME;
  fileNameSpan.setAttribute("data-file-name", "true");
  fileNameSpan.textContent = emptyText;

  const syncFileName = () => {
    const selected = input.files?.[0];
    fileNameSpan.textContent = selected
      ? `${selected.name}${formatFileSizeLabel(selected.size)}`
      : emptyText;
  };

  btn.addEventListener("click", (event) => {
    event.preventDefault();
    input.click();
  });

  wrapper.addEventListener("click", (event) => {
    const target = event.target as Node | null;
    if (target === input || (target && btn.contains(target))) {
      return;
    }
    input.click();
  });

  input.addEventListener("change", syncFileName);

  wrapper.addEventListener("dragover", (event) => {
    event.preventDefault();
    wrapper.classList.add(ADMIN_UI_CLASSES.FILE_PICKER_DRAGOVER);
  });
  wrapper.addEventListener("dragleave", () => {
    wrapper.classList.remove(ADMIN_UI_CLASSES.FILE_PICKER_DRAGOVER);
  });
  wrapper.addEventListener("drop", (event) => {
    event.preventDefault();
    wrapper.classList.remove(ADMIN_UI_CLASSES.FILE_PICKER_DRAGOVER);
    const dropped = event.dataTransfer?.files;
    if (dropped && dropped.length > 0) {
      try {
        input.files = dropped;
      } catch {
        // Ignore read-only files property in non-browser DOM test shims
      }
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });

  options.form?.addEventListener("reset", () => {
    queueMicrotask(syncFileName);
  });

  wrapper.append(input, btn, fileNameSpan);
  return { wrapper, input, syncFileName };
}

type ActionSvgKind =
  | "up"
  | "down"
  | "dots"
  | "edit"
  | "download"
  | "trash"
  | "key"
  | "power";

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

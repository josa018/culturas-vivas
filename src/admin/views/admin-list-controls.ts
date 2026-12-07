import type { UploadProgressState } from "../admin-http-client";
import { clampQuotaPercent, formatAdminMegabytes } from "../admin-store-helpers";
import { ADMIN_UI_CLASSES, ADMIN_UI_TEXT } from "../constants";

const SVG_NS = "http://www.w3.org/2000/svg";
const SKELETON_PLACEHOLDER_COUNT = 3;

export interface ListContextHeaderOptions {
  readonly attrName: string;
  readonly trailingControl?: HTMLElement;
}

export interface ListPaginationBarOptions {
  readonly attrName: string;
  readonly ariaLabel: string;
  readonly onPrev: () => void;
  readonly onNext: () => void;
}

export interface StatusBannersOptions {
  readonly onDismissError?: () => void;
  readonly onDismissSuccess?: () => void;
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

/**
 * Creates a shared storage utilization bar used by Media and Playlist management widgets.
 */
export function createStorageQuotaBar(): {
  readonly element: HTMLElement;
  readonly update: (usedBytes: number, maxBytes: number) => void;
} {
  const element = document.createElement("div");
  element.className = ADMIN_UI_CLASSES.MEDIA_QUOTA_BAR;

  const labelEl = document.createElement("span");
  labelEl.className = ADMIN_UI_CLASSES.MEDIA_QUOTA_LABEL;

  const trackEl = document.createElement("div");
  trackEl.className = ADMIN_UI_CLASSES.MEDIA_QUOTA_TRACK;

  const fillEl = document.createElement("div");
  fillEl.className = ADMIN_UI_CLASSES.MEDIA_QUOTA_FILL;

  trackEl.appendChild(fillEl);
  element.append(labelEl, trackEl);

  const update = (usedBytes: number, maxBytes: number): void => {
    const usedMb = formatAdminMegabytes(usedBytes);
    const maxMb = formatAdminMegabytes(maxBytes);
    const percent = clampQuotaPercent(usedBytes, maxBytes);
    labelEl.textContent = `${usedMb} MB / ${maxMb} MB (${percent}%)`;
    fillEl.style.width = `${percent}%`;
  };

  return { element, update };
}

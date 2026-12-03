import { ExhibitMediaType } from "../../experience/constants";
import {
  isHalfSbsMediaType,
  isVideoMediaType,
  type StandMediaType,
} from "../../experience/media-types";
import {
  CULTURE_PORTAL_TITLES,
  CULTURE_ROOM_IDS,
  type CultureRoomId,
  ROOM_CATALOG,
  ROOM_TITLES,
  RoomId,
  StandId,
} from "../../shared/room-catalog";
import {
  ADMIN_MEDIA_LIMITS,
  ADMIN_UI_CLASSES,
  ADMIN_UI_TEXT,
} from "../constants";
import type {
  AdminMediaItemRecord,
  AdminMediaState,
  AdminMediaStore,
  AdminPortalCoverRecord,
  UploadProgressState,
} from "../media-store";
import {
  createCounterField,
  createFormSectionGroup,
  createInlineEditHeader,
  createInlineErrorBanner,
  createItemActionMenu,
  createLabeledField,
  createListContextHeader,
  createListLoadingSkeleton,
  createListPaginationBar,
  createModernFileInput,
  createStatusBanners,
  createUploadProgressBar,
  paginateSlice,
} from "./admin-form-helpers";

const SVG_NS = "http://www.w3.org/2000/svg";
const BYTES_PER_MIB = 1_048_576;
const PERCENT_MAX = 100;
const ADMIN_MEDIA_FORMAT = {
  STANDARD_2D: "2D",
  HALF_SBS: "SBS",
} as const;

function createPortalChevronSvg(): SVGSVGElement {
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
  svg.classList.add(ADMIN_UI_CLASSES.PORTAL_COVERS_CHEVRON);

  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", "M6 9l6 6 6-6");
  svg.appendChild(path);
  return svg;
}

function resolveMediaKind(
  isVideo: boolean,
  isHalfSbs: boolean,
): StandMediaType {
  if (isVideo) {
    return isHalfSbs
      ? ExhibitMediaType.VIDEO_STEREO_SBS
      : ExhibitMediaType.VIDEO_2D;
  }
  return isHalfSbs
    ? ExhibitMediaType.IMAGE_STEREO_SBS
    : ExhibitMediaType.IMAGE_2D;
}

function getFriendlyMediaTypeLabel(mediaType: StandMediaType): string {
  switch (mediaType) {
    case ExhibitMediaType.IMAGE_STEREO_SBS:
      return ADMIN_UI_TEXT.MEDIA_KIND_IMAGE_SBS;
    case ExhibitMediaType.VIDEO_2D:
      return ADMIN_UI_TEXT.MEDIA_KIND_VIDEO_2D;
    case ExhibitMediaType.VIDEO_STEREO_SBS:
      return ADMIN_UI_TEXT.MEDIA_KIND_VIDEO_SBS;
    case ExhibitMediaType.IMAGE_2D:
    default:
      return ADMIN_UI_TEXT.MEDIA_KIND_IMAGE_2D;
  }
}

function formatMegabytes(bytes: number): number {
  return Math.round(bytes / BYTES_PER_MIB);
}

/**
 * Interactive /admin panel widget for uploading, downloading, editing, reordering, and deleting stand media.
 */
export class MediaManagerWidget {
  private readonly store: AdminMediaStore;
  private container: HTMLElement | null = null;
  private quotaLabelEl: HTMLElement | null = null;
  private quotaFillEl: HTMLElement | null = null;
  private roomSelectEl: HTMLSelectElement | null = null;
  private standSelectEl: HTMLSelectElement | null = null;
  private syncBannersFn:
    | ((error: string | null, success: string | null) => void)
    | null = null;
  private syncProgressFn: ((progress: UploadProgressState | null) => void) | null =
    null;
  private submitBtnEl: HTMLButtonElement | null = null;
  private listEl: HTMLElement | null = null;
  private setStandContextHeaderFn:
    | ((titleText: string, countText: string) => void)
    | null = null;
  private syncPaginationFn: ((page: number, totalPages: number) => void) | null =
    null;
  private portalCoversGridEl: HTMLElement | null = null;
  private unsubscribe: (() => void) | null = null;
  private editingItemId: string | null = null;
  private confirmingDeleteId: string | null = null;
  private posterPreviewObjectUrl: string | null = null;
  private currentPage = 1;
  private lastSelectionKey = "";
  private portalCoversExpanded = false;
  private cardCleanupFns: Array<() => void> = [];

  constructor(store: AdminMediaStore) {
    this.store = store;
  }

  public mount(parent: HTMLElement): void {
    if (this.container) {
      return;
    }

    const section = document.createElement("section");
    section.className = ADMIN_UI_CLASSES.MEDIA_WIDGET;

    const header = document.createElement("div");
    header.className = ADMIN_UI_CLASSES.CARD_HEADER;

    const titleGroup = document.createElement("div");
    titleGroup.className = ADMIN_UI_CLASSES.CARD_TITLE_GROUP;

    const title = document.createElement("h2");
    title.className = ADMIN_UI_CLASSES.CARD_TITLE;
    title.textContent = ADMIN_UI_TEXT.MEDIA_SECTION_TITLE;

    const subtitle = document.createElement("p");
    subtitle.className = ADMIN_UI_CLASSES.CARD_SUBTITLE;
    subtitle.textContent = ADMIN_UI_TEXT.MEDIA_SECTION_SUBTITLE;

    titleGroup.append(title, subtitle);

    const quotaContainer = document.createElement("div");
    quotaContainer.className = ADMIN_UI_CLASSES.MEDIA_QUOTA_BAR;

    const quotaLabel = document.createElement("span");
    quotaLabel.className = ADMIN_UI_CLASSES.MEDIA_QUOTA_LABEL;
    const quotaTrack = document.createElement("div");
    quotaTrack.className = "cv-admin-media-quota-track";
    const quotaFill = document.createElement("div");
    quotaFill.className = ADMIN_UI_CLASSES.MEDIA_QUOTA_FILL;
    quotaTrack.appendChild(quotaFill);
    quotaContainer.append(quotaLabel, quotaTrack);

    header.append(titleGroup, quotaContainer);

    const { toastRegion, syncBanners } = createStatusBanners({
      onDismissError: () => this.store.clearFeedback(),
      onDismissSuccess: () => this.store.clearFeedback(),
    });
    this.syncBannersFn = syncBanners;

    // Group 1: Destination (Room + Stand)
    const roomSelect = document.createElement("select");
    roomSelect.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    roomSelect.setAttribute("data-media-filter", "room");

    for (const roomId of CULTURE_ROOM_IDS) {
      const roomEntry = ROOM_CATALOG[roomId];
      const opt = document.createElement("option");
      opt.value = roomEntry.id;
      opt.textContent = roomEntry.title;
      roomSelect.appendChild(opt);
    }

    const standSelect = document.createElement("select");
    standSelect.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    standSelect.setAttribute("data-media-filter", "stand");

    roomSelect.addEventListener("change", () => {
      this.editingItemId = null;
      this.confirmingDeleteId = null;
      this.store.setSelection(roomSelect.value as RoomId);
    });

    standSelect.addEventListener("change", () => {
      this.editingItemId = null;
      this.confirmingDeleteId = null;
      this.store.setSelection(
        roomSelect.value as RoomId,
        standSelect.value as StandId,
      );
    });

    const destinationGroup = createFormSectionGroup({
      key: "destination",
      legendText: ADMIN_UI_TEXT.MEDIA_FORM_GROUP_DESTINATION,
      children: [
        createLabeledField({
          id: "cv-media-filter-room",
          labelText: ADMIN_UI_TEXT.MEDIA_ROOM_LABEL,
          control: roomSelect,
        }),
        createLabeledField({
          id: "cv-media-filter-stand",
          labelText: ADMIN_UI_TEXT.MEDIA_STAND_LABEL,
          control: standSelect,
        }),
      ],
    });

    // Upload Form organized in 3 flat sections inside a single card
    const form = document.createElement("form");
    form.className = `${ADMIN_UI_CLASSES.CARD} ${ADMIN_UI_CLASSES.MEDIA_FORM}`;
    form.noValidate = true;

    const filePicker = createModernFileInput({
      id: "cv-media-upload-file",
      accept: "image/jpeg,image/png,image/webp,video/mp4",
      dataAttrName: "data-upload-field",
      dataAttrValue: "file",
      form,
    });
    const fileInput = filePicker.input;

    const fileField = createLabeledField({
      id: "cv-media-upload-file",
      labelText: ADMIN_UI_TEXT.MEDIA_FILE_LABEL,
      control: filePicker.wrapper,
      controlTargetForId: fileInput,
      hintText: ADMIN_UI_TEXT.MEDIA_FILE_HINT,
    });

    const formatSelect = document.createElement("select");
    formatSelect.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    formatSelect.setAttribute("data-upload-field", "format");
    const opt2D = document.createElement("option");
    opt2D.value = ADMIN_MEDIA_FORMAT.STANDARD_2D;
    opt2D.textContent = ADMIN_UI_TEXT.MEDIA_FORMAT_2D;
    const optSbs = document.createElement("option");
    optSbs.value = ADMIN_MEDIA_FORMAT.HALF_SBS;
    optSbs.textContent = ADMIN_UI_TEXT.MEDIA_FORMAT_HALF_SBS;
    formatSelect.append(opt2D, optSbs);

    const formatField = createLabeledField({
      id: "cv-media-upload-format",
      labelText: ADMIN_UI_TEXT.MEDIA_FORMAT_LABEL,
      control: formatSelect,
      help: {
        toggleKey: "format",
        popoverId: "cv-media-format-help",
        ariaLabel: ADMIN_UI_TEXT.MEDIA_FORMAT_HELP_ARIA,
        bodyText: ADMIN_UI_TEXT.MEDIA_TECH_HINT_BODY,
      },
    });

    const titleInput = document.createElement("input");
    titleInput.type = "text";
    titleInput.placeholder = ADMIN_UI_TEXT.MEDIA_TITLE_PLACEHOLDER;
    titleInput.required = true;
    titleInput.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    titleInput.setAttribute("data-upload-field", "title");
    const titleField = createCounterField({
      id: "cv-media-upload-title",
      labelText: ADMIN_UI_TEXT.MEDIA_TITLE_LABEL,
      input: titleInput,
      counterAttrName: "data-counter-for",
      counterAttrValue: "title",
      maxLength: ADMIN_MEDIA_LIMITS.MAX_TITLE_LENGTH,
    });

    const creatorInput = document.createElement("input");
    creatorInput.type = "text";
    creatorInput.placeholder = ADMIN_UI_TEXT.MEDIA_CREATOR_PLACEHOLDER;
    creatorInput.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    creatorInput.setAttribute("data-upload-field", "creatorName");
    const creatorField = createCounterField({
      id: "cv-media-upload-creator",
      labelText: ADMIN_UI_TEXT.MEDIA_CREATOR_LABEL,
      input: creatorInput,
      counterAttrName: "data-counter-for",
      counterAttrValue: "creatorName",
      maxLength: ADMIN_MEDIA_LIMITS.MAX_CREATOR_LENGTH,
    });

    const descInput = document.createElement("input");
    descInput.type = "text";
    descInput.placeholder = ADMIN_UI_TEXT.MEDIA_DESC_PLACEHOLDER;
    descInput.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    descInput.setAttribute("data-upload-field", "description");
    const descField = createCounterField({
      id: "cv-media-upload-description",
      labelText: ADMIN_UI_TEXT.MEDIA_DESC_LABEL,
      input: descInput,
      counterAttrName: "data-counter-for",
      counterAttrValue: "description",
      maxLength: ADMIN_MEDIA_LIMITS.MAX_DESCRIPTION_LENGTH,
      fullWidth: true,
    });

    const posterControls = document.createElement("div");
    posterControls.className = `${ADMIN_UI_CLASSES.MEDIA_POSTER_CONTROLS} ${ADMIN_UI_CLASSES.MEDIA_FORM_FULL}`;
    posterControls.setAttribute("data-video-poster-controls", "true");
    posterControls.hidden = true;

    const posterSectionHeading = document.createElement("strong");
    posterSectionHeading.className = ADMIN_UI_CLASSES.MEDIA_FIELD_LABEL;
    posterSectionHeading.textContent = ADMIN_UI_TEXT.MEDIA_POSTER_SECTION_LABEL;

    const seekInput = document.createElement("input");
    seekInput.type = "number";
    seekInput.min = "0";
    seekInput.step = "0.1";
    seekInput.value = String(ADMIN_MEDIA_LIMITS.POSTER_SEEK_SECONDS);
    seekInput.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    seekInput.setAttribute("data-upload-field", "posterSeekSeconds");

    const seekField = createLabeledField({
      id: "cv-media-poster-seek",
      labelText: ADMIN_UI_TEXT.MEDIA_POSTER_TIME_LABEL,
      control: seekInput,
    });

    const capturePreviewBtn = document.createElement("button");
    capturePreviewBtn.type = "button";
    capturePreviewBtn.className = "cv-btn cv-btn--outline cv-admin-btn-inline";
    capturePreviewBtn.textContent = ADMIN_UI_TEXT.MEDIA_POSTER_CAPTURE_BTN;
    capturePreviewBtn.setAttribute("data-action", "capture-poster-preview");

    const customPosterPicker = createModernFileInput({
      id: "cv-media-poster-custom",
      accept: "image/jpeg,image/png,image/webp",
      dataAttrName: "data-upload-field",
      dataAttrValue: "customPoster",
      form,
    });
    const customPosterInput = customPosterPicker.input;

    const customPosterField = createLabeledField({
      id: "cv-media-poster-custom",
      labelText: ADMIN_UI_TEXT.MEDIA_POSTER_CUSTOM_LABEL,
      control: customPosterPicker.wrapper,
      controlTargetForId: customPosterInput,
    });

    const posterPreviewImg = document.createElement("img");
    posterPreviewImg.className = ADMIN_UI_CLASSES.MEDIA_POSTER_PREVIEW;
    posterPreviewImg.setAttribute("data-poster-preview", "true");
    posterPreviewImg.alt = ADMIN_UI_TEXT.MEDIA_POSTER_CAPTURE_BTN;
    posterPreviewImg.hidden = true;

    const setPreviewBlob = (blob: Blob) => {
      if (
        this.posterPreviewObjectUrl &&
        typeof URL.revokeObjectURL === "function"
      ) {
        URL.revokeObjectURL(this.posterPreviewObjectUrl);
      }
      if (typeof URL.createObjectURL === "function") {
        this.posterPreviewObjectUrl = URL.createObjectURL(blob);
        posterPreviewImg.src = this.posterPreviewObjectUrl;
        posterPreviewImg.hidden = false;
      }
    };

    const clearPreview = () => {
      if (
        this.posterPreviewObjectUrl &&
        typeof URL.revokeObjectURL === "function"
      ) {
        URL.revokeObjectURL(this.posterPreviewObjectUrl);
      }
      this.posterPreviewObjectUrl = null;
      posterPreviewImg.hidden = true;
      posterPreviewImg.removeAttribute("src");
    };

    fileInput.addEventListener("change", () => {
      const selectedFile = fileInput.files?.[0];
      const isSelectedVideo = Boolean(selectedFile?.type.startsWith("video/"));
      posterControls.hidden = !isSelectedVideo;
      if (!isSelectedVideo) {
        clearPreview();
      }
    });

    const refreshVideoPosterPreview = () => {
      const selectedFile = fileInput.files?.[0];
      if (!selectedFile || !selectedFile.type.startsWith("video/")) {
        return;
      }
      const parsedSeek = Number(seekInput.value);
      const seekSeconds =
        Number.isFinite(parsedSeek) && parsedSeek >= 0
          ? parsedSeek
          : ADMIN_MEDIA_LIMITS.POSTER_SEEK_SECONDS;
      const isHalfSbs = formatSelect.value === ADMIN_MEDIA_FORMAT.HALF_SBS;
      void this.store
        .previewVideoPoster(selectedFile, seekSeconds, isHalfSbs)
        .then((blob) => {
          if (blob) {
            setPreviewBlob(blob);
          }
        })
        .catch(() => {});
    };

    capturePreviewBtn.addEventListener("click", refreshVideoPosterPreview);

    formatSelect.addEventListener("change", () => {
      const hasCustomPoster = Boolean(
        customPosterInput.files && customPosterInput.files.length > 0,
      );
      if (!hasCustomPoster) {
        refreshVideoPosterPreview();
      }
    });

    customPosterInput.addEventListener("change", () => {
      const customPoster = customPosterInput.files?.[0];
      if (customPoster) {
        setPreviewBlob(customPoster);
      }
    });

    posterControls.append(
      posterSectionHeading,
      seekField,
      capturePreviewBtn,
      customPosterField,
      posterPreviewImg,
    );

    const fileGroup = createFormSectionGroup({
      key: "file",
      legendText: ADMIN_UI_TEXT.MEDIA_FORM_GROUP_FILE,
      children: [fileField, formatField, posterControls],
    });

    const detailsGroup = createFormSectionGroup({
      key: "details",
      legendText: ADMIN_UI_TEXT.MEDIA_FORM_GROUP_DETAILS,
      children: [titleField.wrapper, creatorField.wrapper, descField.wrapper],
    });

    const progressBar = createUploadProgressBar("media");
    this.syncProgressFn = progressBar.syncProgress;

    const formInlineError = createInlineErrorBanner();

    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = `${ADMIN_UI_CLASSES.BUTTON_SUBMIT} ${ADMIN_UI_CLASSES.MEDIA_FORM_FULL}`;
    submitBtn.textContent = ADMIN_UI_TEXT.MEDIA_UPLOAD_BTN;

    form.append(
      destinationGroup,
      fileGroup,
      detailsGroup,
      progressBar.container,
      formInlineError.element,
      submitBtn,
    );

    const restoreDestinationSelects = () => {
      const state = this.store.getState();
      roomSelect.value = state.selectedRoomId;
      standSelect.value = state.selectedStandId;
    };

    roomSelect.addEventListener("change", () => formInlineError.setError(null));
    standSelect.addEventListener("change", () => formInlineError.setError(null));
    fileInput.addEventListener("change", () => formInlineError.setError(null));
    titleInput.addEventListener("input", () => formInlineError.setError(null));

    form.addEventListener("reset", () => {
      formInlineError.setError(null);
      queueMicrotask(restoreDestinationSelects);
    });

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const selectedFile = fileInput.files?.[0];
      if (!selectedFile) {
        formInlineError.setError(ADMIN_UI_TEXT.MEDIA_MISSING_FILE_ERROR);
        return;
      }
      const cleanTitle = titleInput.value.trim();
      if (!cleanTitle) {
        formInlineError.setError(ADMIN_UI_TEXT.MEDIA_MISSING_TITLE_ERROR);
        return;
      }
      formInlineError.setError(null);

      const state = this.store.getState();
      const isVideo = selectedFile.type.startsWith("video/");
      const isHalfSbs = formatSelect.value === ADMIN_MEDIA_FORMAT.HALF_SBS;
      const parsedSeek = Number(seekInput.value);
      const posterSeekSeconds =
        Number.isFinite(parsedSeek) && parsedSeek >= 0 ? parsedSeek : undefined;
      const customPosterFile = isVideo
        ? (customPosterInput.files?.[0] ?? null)
        : null;

      void this.store
        .uploadMedia({
          roomId: state.selectedRoomId,
          standId: state.selectedStandId,
          file: selectedFile,
          customPosterFile,
          posterSeekSeconds,
          mediaKind: resolveMediaKind(isVideo, isHalfSbs),
          title: cleanTitle,
          creatorName: creatorInput.value.trim(),
          description: descInput.value.trim(),
        })
        .then(() => {
          if (!this.store.getState().error) {
            form.reset();
            restoreDestinationSelects();
            filePicker.syncFileName();
            customPosterPicker.syncFileName();
            titleField.syncCounter();
            creatorField.syncCounter();
            descField.syncCounter();
            posterControls.hidden = true;
            clearPreview();
          }
        });
    });

    const standListSection = document.createElement("div");
    standListSection.className = ADMIN_UI_CLASSES.STAND_LIST_SECTION;

    const standListHeader = createListContextHeader({
      attrName: "data-stand-list-header",
    });
    this.setStandContextHeaderFn = standListHeader.setContext;

    const listEl = document.createElement("div");
    listEl.className = ADMIN_UI_CLASSES.MEDIA_LIST;

    const pagination = createListPaginationBar({
      attrName: "data-media-pagination",
      ariaLabel: ADMIN_UI_TEXT.MEDIA_PAGINATION_ARIA,
      onPrev: () => {
        this.currentPage = Math.max(1, this.currentPage - 1);
        this.renderStandList(this.store.getSelectedItems());
      },
      onNext: () => {
        this.currentPage += 1;
        this.renderStandList(this.store.getSelectedItems());
      },
    });
    this.syncPaginationFn = pagination.sync;

    const portalCoversSection = document.createElement("div");
    portalCoversSection.className = ADMIN_UI_CLASSES.PORTAL_COVERS_SECTION;
    portalCoversSection.setAttribute("data-portal-covers-section", "true");

    const portalToggleBtn = document.createElement("button");
    portalToggleBtn.type = "button";
    portalToggleBtn.className = ADMIN_UI_CLASSES.PORTAL_COVERS_TOGGLE;
    portalToggleBtn.setAttribute("data-action", "toggle-portal-covers");
    portalToggleBtn.setAttribute("aria-controls", "cv-portal-covers-body");

    const portalToggleText = document.createElement("div");
    portalToggleText.className = ADMIN_UI_CLASSES.PORTAL_COVERS_TOGGLE_TEXT;

    const portalHeading = document.createElement("h3");
    portalHeading.className = ADMIN_UI_CLASSES.LIST_CONTEXT_TITLE;
    portalHeading.textContent = ADMIN_UI_TEXT.PORTAL_COVERS_TITLE;

    const portalSub = document.createElement("span");
    portalSub.className = ADMIN_UI_CLASSES.MEDIA_FIELD_HINT;
    portalSub.textContent = ADMIN_UI_TEXT.PORTAL_COVERS_SUBTITLE;

    portalToggleText.append(portalHeading, portalSub);

    const portalToggleMeta = document.createElement("span");
    portalToggleMeta.className = ADMIN_UI_CLASSES.PORTAL_COVERS_TOGGLE_META;

    const portalToggleActionLabel = document.createElement("span");
    portalToggleMeta.append(portalToggleActionLabel, createPortalChevronSvg());

    portalToggleBtn.append(portalToggleText, portalToggleMeta);

    const portalCoversBody = document.createElement("div");
    portalCoversBody.id = "cv-portal-covers-body";
    portalCoversBody.className = ADMIN_UI_CLASSES.PORTAL_COVERS_BODY;
    portalCoversBody.setAttribute("data-portal-covers-body", "true");

    const portalCoversGrid = document.createElement("div");
    portalCoversGrid.className = ADMIN_UI_CLASSES.PORTAL_COVERS_GRID;
    portalCoversBody.appendChild(portalCoversGrid);

    const syncPortalCoversToggle = () => {
      portalToggleBtn.setAttribute(
        "aria-expanded",
        String(this.portalCoversExpanded),
      );
      portalToggleActionLabel.textContent = this.portalCoversExpanded
        ? ADMIN_UI_TEXT.PORTAL_COVERS_HIDE_BTN
        : ADMIN_UI_TEXT.PORTAL_COVERS_SHOW_BTN;
      portalCoversBody.hidden = !this.portalCoversExpanded;
    };
    syncPortalCoversToggle();

    portalToggleBtn.addEventListener("click", () => {
      this.portalCoversExpanded = !this.portalCoversExpanded;
      syncPortalCoversToggle();
    });

    portalCoversSection.append(portalToggleBtn, portalCoversBody);

    standListSection.append(
      portalCoversSection,
      standListHeader.header,
      listEl,
      pagination.bar,
    );

    const splitWorkspace = document.createElement("div");
    splitWorkspace.className = ADMIN_UI_CLASSES.SPLIT_WORKSPACE;
    splitWorkspace.setAttribute("data-media-workspace", "split");
    splitWorkspace.append(form, standListSection);

    section.append(header, toastRegion, splitWorkspace);
    parent.appendChild(section);

    this.container = section;
    this.quotaLabelEl = quotaLabel;
    this.quotaFillEl = quotaFill;
    this.roomSelectEl = roomSelect;
    this.standSelectEl = standSelect;
    this.submitBtnEl = submitBtn;
    this.listEl = listEl;
    this.portalCoversGridEl = portalCoversGrid;

    this.unsubscribe = this.store.subscribe((state) => {
      this.renderState(state);
    });
  }

  public unmount(): void {
    this.clearCardCleanups();
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (
      this.posterPreviewObjectUrl &&
      typeof URL.revokeObjectURL === "function"
    ) {
      URL.revokeObjectURL(this.posterPreviewObjectUrl);
    }
    this.posterPreviewObjectUrl = null;
    if (this.container) {
      this.container.remove();
      this.container = null;
    }
    this.quotaLabelEl = null;
    this.quotaFillEl = null;
    this.roomSelectEl = null;
    this.standSelectEl = null;
    this.syncBannersFn = null;
    this.syncProgressFn = null;
    this.submitBtnEl = null;
    this.listEl = null;
    this.setStandContextHeaderFn = null;
    this.syncPaginationFn = null;
    this.portalCoversGridEl = null;
    this.confirmingDeleteId = null;
    this.editingItemId = null;
    this.currentPage = 1;
    this.lastSelectionKey = "";
    this.portalCoversExpanded = false;
  }

  public getElement(): HTMLElement | null {
    return this.container;
  }

  private renderState(state: AdminMediaState): void {
    if (this.quotaLabelEl && this.quotaFillEl) {
      const usedMb = formatMegabytes(state.storageUsageBytes);
      const maxMb = formatMegabytes(state.maxStorageBytes);
      const pct = Math.min(
        PERCENT_MAX,
        Math.round(
          (state.storageUsageBytes / Math.max(1, state.maxStorageBytes)) *
            PERCENT_MAX,
        ),
      );
      this.quotaLabelEl.textContent = `${usedMb} MB / ${maxMb} MB (${pct}%)`;
      this.quotaFillEl.style.width = `${pct}%`;
    }

    if (this.roomSelectEl && this.standSelectEl) {
      this.roomSelectEl.value = state.selectedRoomId;
      const roomStands = ROOM_CATALOG[state.selectedRoomId].stands;
      const expectedValues = roomStands.map((s) => s.standId);
      const currentValues = Array.from(this.standSelectEl.options).map(
        (o) => o.value,
      );
      if (expectedValues.join(",") !== currentValues.join(",")) {
        this.standSelectEl.replaceChildren(
          ...roomStands.map((stand) => {
            const opt = document.createElement("option");
            opt.value = stand.standId;
            opt.textContent = stand.label;
            return opt;
          }),
        );
      }
      this.standSelectEl.value = state.selectedStandId;
    }

    this.syncBannersFn?.(state.error, state.successMessage);
    this.syncProgressFn?.(state.uploadProgress);

    if (this.submitBtnEl) {
      this.submitBtnEl.disabled = state.isUploading;
      this.submitBtnEl.textContent = state.isUploading
        ? ADMIN_UI_TEXT.MEDIA_UPLOADING_BTN
        : ADMIN_UI_TEXT.MEDIA_UPLOAD_BTN;
    }

    const selectionKey = `${state.selectedRoomId}:${state.selectedStandId}`;
    if (selectionKey !== this.lastSelectionKey) {
      this.lastSelectionKey = selectionKey;
      this.currentPage = 1;
    }

    const selectedItems = this.store.getSelectedItems();
    const activeStand = ROOM_CATALOG[state.selectedRoomId].stands.find(
      (s) => s.standId === state.selectedStandId,
    );
    const countUnit =
      selectedItems.length === 1
        ? ADMIN_UI_TEXT.MEDIA_LIST_COUNT_SINGULAR
        : ADMIN_UI_TEXT.MEDIA_LIST_COUNT_PLURAL;
    this.setStandContextHeaderFn?.(
      `${ADMIN_UI_TEXT.MEDIA_LIST_HEADING_PREFIX}${ROOM_TITLES[state.selectedRoomId]}${ADMIN_UI_TEXT.MEDIA_LIST_HEADING_SEPARATOR}${activeStand?.label ?? state.selectedStandId}`,
      `${selectedItems.length}${countUnit}`,
    );

    this.renderPortalCovers(
      state.portalCovers,
      state.isUploading,
      state.isLoading,
    );
    this.renderStandList(selectedItems, state.isLoading);
  }

  private renderPortalCovers(
    portalCovers: readonly AdminPortalCoverRecord[],
    isUploading: boolean,
    isLoading = false,
  ): void {
    if (!this.portalCoversGridEl) {
      return;
    }

    const coverByRoom = new Map(portalCovers.map((c) => [c.roomId, c]));
    const slots = CULTURE_ROOM_IDS.map((roomId) => {
      const slot = document.createElement("div");
      slot.className = ADMIN_UI_CLASSES.PORTAL_COVER_CARD;
      slot.setAttribute("data-portal-room", roomId);

      const cultureName =
        CULTURE_PORTAL_TITLES[roomId as CultureRoomId] ?? ROOM_TITLES[roomId];

      const label = document.createElement("span");
      label.className = ADMIN_UI_CLASSES.MEDIA_FIELD_LABEL;
      label.textContent = cultureName;

      const existing = coverByRoom.get(roomId);
      const actionLabel = existing
        ? ADMIN_UI_TEXT.PORTAL_COVER_REPLACE_BTN
        : ADMIN_UI_TEXT.PORTAL_COVER_UPLOAD_BTN;

      const fileInput = document.createElement("input");
      fileInput.type = "file";
      fileInput.id = `cv-portal-cover-file-${roomId.toLowerCase()}`;
      fileInput.accept = "image/jpeg,image/png,image/webp";
      fileInput.className = ADMIN_UI_CLASSES.FILE_PICKER_INPUT;
      fileInput.disabled = isUploading || isLoading;
      fileInput.setAttribute("data-portal-cover-input", roomId);
      fileInput.addEventListener("change", () => {
        const file = fileInput.files?.[0];
        if (!file) {
          return;
        }
        void this.store.uploadPortalCover(roomId, file);
        fileInput.value = "";
      });

      const previewBtn = document.createElement("button");
      previewBtn.type = "button";
      previewBtn.className = ADMIN_UI_CLASSES.PORTAL_COVER_PREVIEW;
      previewBtn.setAttribute("data-action", "select-portal-cover");
      previewBtn.setAttribute("aria-label", `${actionLabel} — ${cultureName}`);
      previewBtn.disabled = isUploading || isLoading;
      previewBtn.addEventListener("click", (event) => {
        event.preventDefault();
        fileInput.click();
      });

      const overlay = document.createElement("span");
      if (existing) {
        const img = document.createElement("img");
        img.src = existing.imageUrl;
        img.alt = cultureName;
        overlay.className = ADMIN_UI_CLASSES.PORTAL_COVER_OVERLAY;
        overlay.textContent = actionLabel;
        previewBtn.append(img, overlay);
      } else {
        overlay.className = `${ADMIN_UI_CLASSES.PORTAL_COVER_OVERLAY} ${ADMIN_UI_CLASSES.PORTAL_COVER_OVERLAY_EMPTY}`;
        overlay.textContent = isLoading
          ? ADMIN_UI_TEXT.MEDIA_LOADING
          : actionLabel;
        previewBtn.appendChild(overlay);
      }

      slot.append(label, fileInput, previewBtn);
      return slot;
    });

    this.portalCoversGridEl.replaceChildren(...slots);
  }

  private clearCardCleanups(): void {
    for (const cleanup of this.cardCleanupFns) {
      cleanup();
    }
    this.cardCleanupFns = [];
  }

  private renderStandList(
    items: readonly AdminMediaItemRecord[],
    isLoading = false,
  ): void {
    this.clearCardCleanups();
    if (!this.listEl) {
      return;
    }
    if (isLoading) {
      this.syncPaginationFn?.(1, 1);
      this.listEl.replaceChildren(
        createListLoadingSkeleton("media", ADMIN_UI_TEXT.MEDIA_LOADING),
      );
      return;
    }
    if (items.length === 0) {
      this.currentPage = 1;
      this.syncPaginationFn?.(1, 1);
      const emptyMsg = document.createElement("p");
      emptyMsg.textContent = ADMIN_UI_TEXT.MEDIA_EMPTY_STAND;
      this.listEl.replaceChildren(emptyMsg);
      return;
    }

    const { page, totalPages, startIndex, pageItems } = paginateSlice(
      items,
      this.currentPage,
      ADMIN_MEDIA_LIMITS.LIST_PAGE_SIZE,
    );
    this.currentPage = page;
    this.syncPaginationFn?.(page, totalPages);

    const cards = pageItems.map((item, idx) =>
      this.buildItemCard(
        item,
        startIndex + idx === 0,
        startIndex + idx === items.length - 1,
      ),
    );
    this.listEl.replaceChildren(...cards);
  }

  private buildItemCard(
    item: AdminMediaItemRecord,
    isFirst: boolean,
    isLast: boolean,
  ): HTMLElement {
    const isEditing = this.editingItemId === item.id;
    const card = document.createElement("article");
    card.className = isEditing
      ? `${ADMIN_UI_CLASSES.MEDIA_ITEM_CARD} ${ADMIN_UI_CLASSES.MEDIA_ITEM_EDITING}`
      : ADMIN_UI_CLASSES.MEDIA_ITEM_CARD;
    card.setAttribute("data-item-id", item.id);

    const thumb = document.createElement("img");
    thumb.className = ADMIN_UI_CLASSES.MEDIA_ITEM_THUMB;
    thumb.src = item.posterUrl || item.mediaUrl;
    thumb.alt = item.title;

    const info = document.createElement("div");
    info.className = "cv-admin-media-item-info";

    const titleEl = document.createElement("strong");
    titleEl.textContent = item.title;

    const chipEl = document.createElement("span");
    chipEl.className = ADMIN_UI_CLASSES.MEDIA_FORMAT_CHIP;
    chipEl.textContent = getFriendlyMediaTypeLabel(item.mediaType);

    info.append(titleEl, chipEl);

    if (item.creatorName.trim().length > 0) {
      const creatorEl = document.createElement("span");
      creatorEl.textContent = `${ADMIN_UI_TEXT.MEDIA_CREATOR_PREFIX}${item.creatorName.trim()}`;
      info.appendChild(creatorEl);
    }

    const actions = createItemActionMenu({
      itemId: item.id,
      isFirst,
      isLast,
      isConfirmingDelete: this.confirmingDeleteId === item.id,
      actionAttr: "data-action",
      onMoveUp: () => {
        void this.store.moveItem(item.id, "up");
      },
      onMoveDown: () => {
        void this.store.moveItem(item.id, "down");
      },
      onDownload: () => {
        void this.store.requestDownload(item.id);
      },
      onEdit: () => {
        this.confirmingDeleteId = null;
        this.editingItemId = this.editingItemId === item.id ? null : item.id;
        this.renderStandList(this.store.getSelectedItems());
      },
      deletePromptText: ADMIN_UI_TEXT.MEDIA_DELETE_CONFIRM_PROMPT,
      onRequestDelete: () => {
        this.confirmingDeleteId = item.id;
        this.renderStandList(this.store.getSelectedItems());
      },
      onConfirmDelete: () => {
        this.confirmingDeleteId = null;
        void this.store.deleteItem(item.id);
      },
      onCancelDelete: () => {
        this.confirmingDeleteId = null;
        this.renderStandList(this.store.getSelectedItems());
      },
      onCleanup: (fn) => {
        this.cardCleanupFns.push(fn);
      },
    });
    card.append(thumb, info, actions);

    const itemSuccess = this.store.getState().itemSuccess;
    if (itemSuccess && itemSuccess.itemId === item.id) {
      const itemBanner = document.createElement("p");
      itemBanner.className = `${ADMIN_UI_CLASSES.SUCCESS_CONTAINER} ${ADMIN_UI_CLASSES.SUCCESS_TEXT} ${ADMIN_UI_CLASSES.ITEM_SUCCESS_BANNER}`;
      itemBanner.setAttribute("role", "status");
      itemBanner.setAttribute("data-item-success", "true");
      itemBanner.textContent = itemSuccess.message;
      card.appendChild(itemBanner);
    }

    if (this.editingItemId === item.id) {
      card.appendChild(this.buildInlineEditForm(item));
    }

    return card;
  }

  private buildInlineEditForm(item: AdminMediaItemRecord): HTMLFormElement {
    const form = document.createElement("form");
    form.className = ADMIN_UI_CLASSES.MEDIA_EDIT_FORM;
    form.noValidate = true;

    const titleInput = document.createElement("input");
    titleInput.type = "text";
    titleInput.value = item.title;
    titleInput.placeholder = ADMIN_UI_TEXT.MEDIA_TITLE_PLACEHOLDER;
    titleInput.required = true;
    titleInput.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    titleInput.setAttribute("data-edit-field", "title");
    const titleField = createCounterField({
      id: `cv-media-edit-title-${item.id}`,
      labelText: ADMIN_UI_TEXT.MEDIA_TITLE_LABEL,
      input: titleInput,
      counterAttrName: "data-counter-for",
      counterAttrValue: "edit-title",
      maxLength: ADMIN_MEDIA_LIMITS.MAX_TITLE_LENGTH,
      fullWidth: true,
    });

    const creatorInput = document.createElement("input");
    creatorInput.type = "text";
    creatorInput.value = item.creatorName;
    creatorInput.placeholder = ADMIN_UI_TEXT.MEDIA_CREATOR_PLACEHOLDER;
    creatorInput.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    creatorInput.setAttribute("data-edit-field", "creatorName");
    const creatorField = createCounterField({
      id: `cv-media-edit-creator-${item.id}`,
      labelText: ADMIN_UI_TEXT.MEDIA_CREATOR_LABEL,
      input: creatorInput,
      counterAttrName: "data-counter-for",
      counterAttrValue: "edit-creatorName",
      maxLength: ADMIN_MEDIA_LIMITS.MAX_CREATOR_LENGTH,
    });

    const descInput = document.createElement("input");
    descInput.type = "text";
    descInput.value = item.description;
    descInput.placeholder = ADMIN_UI_TEXT.MEDIA_DESC_PLACEHOLDER;
    descInput.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    descInput.setAttribute("data-edit-field", "description");
    const descField = createCounterField({
      id: `cv-media-edit-desc-${item.id}`,
      labelText: ADMIN_UI_TEXT.MEDIA_DESC_LABEL,
      input: descInput,
      counterAttrName: "data-counter-for",
      counterAttrValue: "edit-description",
      maxLength: ADMIN_MEDIA_LIMITS.MAX_DESCRIPTION_LENGTH,
      fullWidth: true,
    });

    const formatSelect = document.createElement("select");
    formatSelect.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    formatSelect.setAttribute("data-edit-field", "format");
    const opt2D = document.createElement("option");
    opt2D.value = ADMIN_MEDIA_FORMAT.STANDARD_2D;
    opt2D.textContent = ADMIN_UI_TEXT.MEDIA_FORMAT_2D;
    const optSbs = document.createElement("option");
    optSbs.value = ADMIN_MEDIA_FORMAT.HALF_SBS;
    optSbs.textContent = ADMIN_UI_TEXT.MEDIA_FORMAT_HALF_SBS;
    formatSelect.append(opt2D, optSbs);
    formatSelect.value = isHalfSbsMediaType(item.mediaType)
      ? ADMIN_MEDIA_FORMAT.HALF_SBS
      : ADMIN_MEDIA_FORMAT.STANDARD_2D;

    const formatField = createLabeledField({
      id: `cv-media-edit-format-${item.id}`,
      labelText: ADMIN_UI_TEXT.MEDIA_FORMAT_LABEL,
      control: formatSelect,
    });

    const editInlineError = createInlineErrorBanner();
    titleInput.addEventListener("input", () => editInlineError.setError(null));

    const editActions = document.createElement("div");
    editActions.className = `${ADMIN_UI_CLASSES.MEDIA_ITEM_ACTIONS} ${ADMIN_UI_CLASSES.MEDIA_FORM_FULL}`;

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = ADMIN_UI_CLASSES.BUTTON_INLINE;
    cancelBtn.textContent = ADMIN_UI_TEXT.MEDIA_CANCEL_BTN;
    cancelBtn.setAttribute("data-action", "cancel-edit");
    cancelBtn.addEventListener("click", () => {
      this.editingItemId = null;
      this.renderStandList(this.store.getSelectedItems());
    });

    const saveBtn = document.createElement("button");
    saveBtn.type = "submit";
    saveBtn.className = "cv-btn cv-btn--primary cv-admin-btn-inline";
    saveBtn.textContent = ADMIN_UI_TEXT.MEDIA_SAVE_BTN;
    saveBtn.setAttribute("data-action", "save-edit");

    editActions.append(cancelBtn, saveBtn);

    form.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        this.editingItemId = null;
        this.renderStandList(this.store.getSelectedItems());
      }
    });

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const cleanTitle = titleInput.value.trim();
      if (!cleanTitle) {
        editInlineError.setError(ADMIN_UI_TEXT.MEDIA_MISSING_TITLE_ERROR);
        return;
      }
      editInlineError.setError(null);
      const nextKind = resolveMediaKind(
        isVideoMediaType(item.mediaType),
        formatSelect.value === ADMIN_MEDIA_FORMAT.HALF_SBS,
      );
      saveBtn.disabled = true;
      void this.store
        .updateItemMetadata({
          id: item.id,
          title: cleanTitle,
          creatorName: creatorInput.value.trim(),
          description: descInput.value.trim(),
          mediaKind: nextKind,
        })
        .then((ok) => {
          saveBtn.disabled = false;
          if (ok) {
            this.editingItemId = null;
            this.renderStandList(this.store.getSelectedItems());
          }
        });
    });

    form.append(
      createInlineEditHeader(ADMIN_UI_TEXT.MEDIA_EDIT_FORM_HEADING),
      titleField.wrapper,
      creatorField.wrapper,
      formatField,
      descField.wrapper,
      editInlineError.element,
      editActions,
    );

    if (isVideoMediaType(item.mediaType)) {
      const posterSection = document.createElement("div");
      posterSection.className = `${ADMIN_UI_CLASSES.MEDIA_EDIT_SUBSECTION} ${ADMIN_UI_CLASSES.MEDIA_FORM_FULL}`;

      const posterLabel = document.createElement("label");
      posterLabel.className = ADMIN_UI_CLASSES.MEDIA_FIELD_LABEL;
      posterLabel.htmlFor = `cv-media-edit-poster-${item.id}`;
      posterLabel.textContent = ADMIN_UI_TEXT.MEDIA_EDIT_POSTER_HEADING;

      const posterFilePicker = createModernFileInput({
        id: `cv-media-edit-poster-${item.id}`,
        accept: "image/jpeg,image/png,image/webp",
        dataAttrName: "data-edit-field",
        dataAttrValue: "posterFile",
      });
      const posterFileInput = posterFilePicker.input;
      posterFileInput.id = `cv-media-edit-poster-${item.id}`;

      const posterInlineError = createInlineErrorBanner();
      posterFileInput.addEventListener("change", () =>
        posterInlineError.setError(null),
      );

      const replacePosterBtn = document.createElement("button");
      replacePosterBtn.type = "button";
      replacePosterBtn.className = "cv-btn cv-btn--outline cv-admin-btn-inline";
      replacePosterBtn.textContent = ADMIN_UI_TEXT.MEDIA_CHANGE_POSTER_BTN;
      replacePosterBtn.setAttribute("data-action", "replace-poster");
      replacePosterBtn.addEventListener("click", () => {
        const posterFile = posterFileInput.files?.[0];
        if (!posterFile) {
          posterInlineError.setError(ADMIN_UI_TEXT.MEDIA_MISSING_POSTER_ERROR);
          return;
        }
        posterInlineError.setError(null);
        replacePosterBtn.disabled = true;
        void this.store
          .replaceVideoPoster(item.id, posterFile)
          .then((ok) => {
            replacePosterBtn.disabled = false;
            if (ok) {
              this.editingItemId = null;
              this.renderStandList(this.store.getSelectedItems());
            }
          });
      });

      const posterRow = document.createElement("div");
      posterRow.className = ADMIN_UI_CLASSES.MEDIA_EDIT_POSTER_ROW;
      posterRow.append(posterFilePicker.wrapper, replacePosterBtn);

      posterSection.append(posterLabel, posterRow, posterInlineError.element);
      form.appendChild(posterSection);
    }

    return form;
  }
}

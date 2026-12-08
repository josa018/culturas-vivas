import {
  CULTURE_ROOM_IDS,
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
  UploadProgressState,
} from "../media-store";
import {
  createCounterField,
  createFormSectionGroup,
  createInlineErrorBanner,
  createLabeledField,
  createListContextHeader,
  createListLoadingSkeleton,
  createListPaginationBar,
  createModernFileInput,
  createStatusBanners,
  createStorageQuotaBar,
  createUploadProgressBar,
  paginateSlice,
} from "./admin-form-helpers";
import {
  ADMIN_MEDIA_FORMAT,
  createMediaItemCard,
  resolveMediaKind,
} from "./media-item-card";
import { PortalCoversPanel } from "./portal-covers-panel";

/**
 * Interactive /admin panel widget for uploading, downloading, editing, reordering, and deleting stand media.
 */
export class MediaManagerWidget {
  private readonly store: AdminMediaStore;
  private container: HTMLElement | null = null;
  private updateQuotaFn: ((usedBytes: number, maxBytes: number) => void) | null =
    null;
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
  private portalCoversPanel: PortalCoversPanel | null = null;
  private unsubscribe: (() => void) | null = null;
  private editingItemId: string | null = null;
  private confirmingDeleteId: string | null = null;
  private posterPreviewObjectUrl: string | null = null;
  private currentPage = 1;
  private lastSelectionKey = "";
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

    const quotaBar = createStorageQuotaBar();
    this.updateQuotaFn = quotaBar.update;

    header.append(titleGroup, quotaBar.element);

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

    const portalCoversPanel = new PortalCoversPanel({
      onUploadCover: (roomId, file) => {
        void this.store.uploadPortalCover(roomId, file);
      },
    });
    this.portalCoversPanel = portalCoversPanel;

    standListSection.append(
      portalCoversPanel.element,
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
    this.roomSelectEl = roomSelect;
    this.standSelectEl = standSelect;
    this.submitBtnEl = submitBtn;
    this.listEl = listEl;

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
    this.updateQuotaFn = null;
    this.roomSelectEl = null;
    this.standSelectEl = null;
    this.syncBannersFn = null;
    this.syncProgressFn = null;
    this.submitBtnEl = null;
    this.listEl = null;
    this.setStandContextHeaderFn = null;
    this.syncPaginationFn = null;
    this.portalCoversPanel?.reset();
    this.portalCoversPanel = null;
    this.confirmingDeleteId = null;
    this.editingItemId = null;
    this.currentPage = 1;
    this.lastSelectionKey = "";
  }

  public getElement(): HTMLElement | null {
    return this.container;
  }

  private renderState(state: AdminMediaState): void {
    this.updateQuotaFn?.(state.storageUsageBytes, state.maxStorageBytes);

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

    this.portalCoversPanel?.render(
      state.portalCovers,
      state.isUploading,
      state.isLoading,
    );
    this.renderStandList(selectedItems, state.isLoading);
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

    const itemSuccess = this.store.getState().itemSuccess;
    const cards = pageItems.map((item, idx) =>
      createMediaItemCard({
        item,
        isFirst: startIndex + idx === 0,
        isLast: startIndex + idx === items.length - 1,
        isEditing: this.editingItemId === item.id,
        isConfirmingDelete: this.confirmingDeleteId === item.id,
        itemSuccess,
        onMoveUp: () => {
          void this.store.moveItem(item.id, "up");
        },
        onMoveDown: () => {
          void this.store.moveItem(item.id, "down");
        },
        onDownload: () => {
          void this.store.requestDownload(item.id);
        },
        onToggleEdit: () => {
          this.confirmingDeleteId = null;
          this.editingItemId = this.editingItemId === item.id ? null : item.id;
          this.renderStandList(this.store.getSelectedItems());
        },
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
        onSaveEdit: (input) => this.store.updateItemMetadata(input),
        onReplacePoster: (id, posterFile) =>
          this.store.replaceVideoPoster(id, posterFile),
        onCancelEdit: () => {
          this.editingItemId = null;
          this.renderStandList(this.store.getSelectedItems());
        },
        onEditComplete: () => {
          this.editingItemId = null;
          this.renderStandList(this.store.getSelectedItems());
        },
        onCleanup: (fn) => {
          this.cardCleanupFns.push(fn);
        },
      }),
    );
    this.listEl.replaceChildren(...cards);
  }
}

import { ROOM_CATALOG, ROOM_TITLES, RoomId } from "../../shared/room-catalog";
import {
  ADMIN_AUDIO_LIMITS,
  ADMIN_UI_CLASSES,
  ADMIN_UI_TEXT,
} from "../constants";
import type { UploadProgressState } from "../admin-http-client";
import type {
  AdminAudioPlaybackMode,
  AdminAudioState,
  AdminAudioStore,
  AdminAudioTrackRecord,
} from "../audio-store";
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

const BYTES_PER_MIB = 1_048_576;
const PERCENT_MAX = 100;
const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;

function formatMegabytes(bytes: number): number {
  return Math.round(bytes / BYTES_PER_MIB);
}

function formatDuration(durationMs: number | null): string | null {
  if (durationMs === null || !Number.isFinite(durationMs) || durationMs <= 0) {
    return null;
  }
  const totalSeconds = Math.round(durationMs / MS_PER_SECOND);
  const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
  const seconds = totalSeconds % SECONDS_PER_MINUTE;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function getFriendlyAudioFormatLabel(mimeType: string): string {
  return mimeType.toLowerCase().includes("mp4")
    ? ADMIN_UI_TEXT.AUDIO_FORMAT_M4A
    : ADMIN_UI_TEXT.AUDIO_FORMAT_MP3;
}

/**
 * Interactive /admin panel widget for managing, previewing, and downloading per-room music playlists.
 */
export class PlaylistManagerWidget {
  private readonly store: AdminAudioStore;
  private container: HTMLElement | null = null;
  private quotaLabelEl: HTMLElement | null = null;
  private quotaFillEl: HTMLElement | null = null;
  private roomSelectEl: HTMLSelectElement | null = null;
  private modeSelectEl: HTMLSelectElement | null = null;
  private syncProgressFn: ((progress: UploadProgressState | null) => void) | null =
    null;
  private syncBannersFn:
    | ((error: string | null, success: string | null) => void)
    | null = null;
  private submitBtnEl: HTMLButtonElement | null = null;
  private listEl: HTMLElement | null = null;
  private setAudioContextHeaderFn:
    | ((titleText: string, countText: string) => void)
    | null = null;
  private syncPaginationFn: ((page: number, totalPages: number) => void) | null =
    null;
  private unsubscribe: (() => void) | null = null;
  private editingTrackId: string | null = null;
  private confirmingDeleteId: string | null = null;
  private currentPage = 1;
  private lastRoomId: RoomId | null = null;
  private cardCleanupFns: Array<() => void> = [];

  constructor(store: AdminAudioStore) {
    this.store = store;
  }

  public mount(parent: HTMLElement): void {
    if (this.container) {
      return;
    }

    const section = document.createElement("section");
    section.className = ADMIN_UI_CLASSES.AUDIO_WIDGET;

    const header = document.createElement("div");
    header.className = ADMIN_UI_CLASSES.CARD_HEADER;

    const titleGroup = document.createElement("div");
    titleGroup.className = ADMIN_UI_CLASSES.CARD_TITLE_GROUP;

    const title = document.createElement("h2");
    title.className = ADMIN_UI_CLASSES.CARD_TITLE;
    title.textContent = ADMIN_UI_TEXT.AUDIO_SECTION_TITLE;

    const subtitle = document.createElement("p");
    subtitle.className = ADMIN_UI_CLASSES.CARD_SUBTITLE;
    subtitle.textContent = ADMIN_UI_TEXT.AUDIO_SECTION_SUBTITLE;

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

    // Room selector (Group 1) & playback mode control (for track list header)
    const roomSelect = document.createElement("select");
    roomSelect.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    roomSelect.setAttribute("data-audio-filter", "room");

    for (const roomEntry of Object.values(ROOM_CATALOG)) {
      const opt = document.createElement("option");
      opt.value = roomEntry.id;
      opt.textContent = roomEntry.title;
      roomSelect.appendChild(opt);
    }

    roomSelect.addEventListener("change", () => {
      this.editingTrackId = null;
      this.confirmingDeleteId = null;
      void this.store.setRoom(roomSelect.value as RoomId);
    });

    const modeSelect = document.createElement("select");
    modeSelect.className = `${ADMIN_UI_CLASSES.INPUT_TEXT} ${ADMIN_UI_CLASSES.AUDIO_MODE_SELECT}`;
    modeSelect.setAttribute("data-audio-control", "playback-mode");

    const seqOpt = document.createElement("option");
    seqOpt.value = "SEQUENTIAL";
    seqOpt.textContent = ADMIN_UI_TEXT.AUDIO_MODE_SEQUENTIAL;
    const shuffleOpt = document.createElement("option");
    shuffleOpt.value = "SHUFFLE";
    shuffleOpt.textContent = ADMIN_UI_TEXT.AUDIO_MODE_SHUFFLE;
    modeSelect.append(seqOpt, shuffleOpt);

    modeSelect.addEventListener("change", () => {
      void this.store.setPlaybackMode(
        this.store.getState().selectedRoomId,
        modeSelect.value as AdminAudioPlaybackMode,
      );
    });

    const destinationGroup = createFormSectionGroup({
      key: "destination",
      legendText: ADMIN_UI_TEXT.AUDIO_FORM_GROUP_DESTINATION,
      children: [
        createLabeledField({
          id: "cv-audio-filter-room",
          labelText: ADMIN_UI_TEXT.AUDIO_ROOM_LABEL,
          control: roomSelect,
        }),
      ],
    });

    // Upload form organized in 3 flat sections inside a single card
    const form = document.createElement("form");
    form.className = `${ADMIN_UI_CLASSES.CARD} ${ADMIN_UI_CLASSES.MEDIA_FORM}`;
    form.noValidate = true;

    const filePicker = createModernFileInput({
      id: "cv-audio-upload-file",
      accept: ".mp3,.m4a,audio/mpeg,audio/mp4",
      dataAttrName: "data-audio-upload",
      dataAttrValue: "file",
      form,
    });
    const fileInput = filePicker.input;

    const fileField = createLabeledField({
      id: "cv-audio-upload-file",
      labelText: ADMIN_UI_TEXT.AUDIO_FILE_LABEL,
      control: filePicker.wrapper,
      controlTargetForId: fileInput,
      fullWidth: true,
      help: {
        toggleKey: "audio-format",
        popoverId: "cv-audio-format-help",
        ariaLabel: ADMIN_UI_TEXT.AUDIO_TECH_HINT_SUMMARY,
        bodyText: ADMIN_UI_TEXT.AUDIO_TECH_HINT_BODY,
      },
    });

    const fileGroup = createFormSectionGroup({
      key: "file",
      legendText: ADMIN_UI_TEXT.AUDIO_FORM_GROUP_FILE,
      children: [fileField],
    });

    const titleInput = document.createElement("input");
    titleInput.type = "text";
    titleInput.placeholder = ADMIN_UI_TEXT.AUDIO_TITLE_PLACEHOLDER;
    titleInput.required = true;
    titleInput.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    titleInput.setAttribute("data-audio-upload", "title");
    const titleField = createCounterField({
      id: "cv-audio-upload-title",
      labelText: ADMIN_UI_TEXT.AUDIO_TITLE_LABEL,
      input: titleInput,
      counterAttrName: "data-audio-counter",
      counterAttrValue: "title",
      maxLength: ADMIN_AUDIO_LIMITS.MAX_TITLE_LENGTH,
    });

    const creditInput = document.createElement("input");
    creditInput.type = "text";
    creditInput.placeholder = ADMIN_UI_TEXT.AUDIO_CREDIT_PLACEHOLDER;
    creditInput.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    creditInput.setAttribute("data-audio-upload", "artistCredit");
    const creditField = createCounterField({
      id: "cv-audio-upload-credit",
      labelText: ADMIN_UI_TEXT.AUDIO_CREDIT_LABEL,
      input: creditInput,
      counterAttrName: "data-audio-counter",
      counterAttrValue: "artistCredit",
      maxLength: ADMIN_AUDIO_LIMITS.MAX_CREDIT_LENGTH,
    });

    const licenseInput = document.createElement("input");
    licenseInput.type = "text";
    licenseInput.placeholder = ADMIN_UI_TEXT.AUDIO_LICENSE_PLACEHOLDER;
    licenseInput.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    licenseInput.setAttribute("data-audio-upload", "licenseNote");
    const licenseField = createCounterField({
      id: "cv-audio-upload-license",
      labelText: ADMIN_UI_TEXT.AUDIO_LICENSE_LABEL,
      input: licenseInput,
      counterAttrName: "data-audio-counter",
      counterAttrValue: "licenseNote",
      maxLength: ADMIN_AUDIO_LIMITS.MAX_LICENSE_LENGTH,
      fullWidth: true,
    });

    const detailsGroup = createFormSectionGroup({
      key: "details",
      legendText: ADMIN_UI_TEXT.AUDIO_FORM_GROUP_DETAILS,
      children: [titleField.wrapper, creditField.wrapper, licenseField.wrapper],
    });

    const progressBar = createUploadProgressBar("audio");
    this.syncProgressFn = progressBar.syncProgress;

    const formInlineError = createInlineErrorBanner();

    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = `${ADMIN_UI_CLASSES.BUTTON_SUBMIT} ${ADMIN_UI_CLASSES.MEDIA_FORM_FULL}`;
    submitBtn.textContent = ADMIN_UI_TEXT.AUDIO_UPLOAD_BTN;

    form.append(
      destinationGroup,
      fileGroup,
      detailsGroup,
      progressBar.container,
      formInlineError.element,
      submitBtn,
    );

    const restoreDestinationRoom = () => {
      roomSelect.value = this.store.getState().selectedRoomId;
    };

    roomSelect.addEventListener("change", () => formInlineError.setError(null));
    fileInput.addEventListener("change", () => formInlineError.setError(null));
    titleInput.addEventListener("input", () => formInlineError.setError(null));

    form.addEventListener("reset", () => {
      formInlineError.setError(null);
      queueMicrotask(restoreDestinationRoom);
    });

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const selectedFile = fileInput.files?.[0];
      if (!selectedFile) {
        formInlineError.setError(ADMIN_UI_TEXT.AUDIO_MISSING_FILE_ERROR);
        return;
      }
      if (!titleInput.value.trim()) {
        formInlineError.setError(ADMIN_UI_TEXT.AUDIO_MISSING_TITLE_ERROR);
        return;
      }
      formInlineError.setError(null);
      const state = this.store.getState();
      void this.store
        .uploadTrack({
          roomId: state.selectedRoomId,
          file: selectedFile,
          title: titleInput.value,
          artistCredit: creditInput.value,
          licenseNote: licenseInput.value,
        })
        .then(() => {
          if (!this.store.getState().error) {
            form.reset();
            restoreDestinationRoom();
            filePicker.syncFileName();
            titleField.syncCounter();
            creditField.syncCounter();
            licenseField.syncCounter();
          }
        });
    });

    const modeField = createLabeledField({
      id: "cv-audio-playback-mode",
      labelText: ADMIN_UI_TEXT.AUDIO_PLAYBACK_MODE_LABEL,
      control: modeSelect,
    });

    const audioListSection = document.createElement("div");
    audioListSection.className = ADMIN_UI_CLASSES.STAND_LIST_SECTION;

    const audioListHeader = createListContextHeader({
      attrName: "data-audio-list-header",
      trailingControl: modeField,
    });
    this.setAudioContextHeaderFn = audioListHeader.setContext;

    const listEl = document.createElement("div");
    listEl.className = ADMIN_UI_CLASSES.MEDIA_LIST;

    const pagination = createListPaginationBar({
      attrName: "data-audio-pagination",
      ariaLabel: ADMIN_UI_TEXT.AUDIO_PAGINATION_ARIA,
      onPrev: () => {
        this.currentPage = Math.max(1, this.currentPage - 1);
        this.renderTrackList(this.store.getState());
      },
      onNext: () => {
        this.currentPage += 1;
        this.renderTrackList(this.store.getState());
      },
    });
    this.syncPaginationFn = pagination.sync;

    audioListSection.append(audioListHeader.header, listEl, pagination.bar);

    const splitWorkspace = document.createElement("div");
    splitWorkspace.className = ADMIN_UI_CLASSES.SPLIT_WORKSPACE;
    splitWorkspace.setAttribute("data-audio-workspace", "split");
    splitWorkspace.append(form, audioListSection);

    section.append(header, toastRegion, splitWorkspace);
    parent.appendChild(section);

    this.container = section;
    this.quotaLabelEl = quotaLabel;
    this.quotaFillEl = quotaFill;
    this.roomSelectEl = roomSelect;
    this.modeSelectEl = modeSelect;
    this.submitBtnEl = submitBtn;
    this.listEl = listEl;

    this.unsubscribe = this.store.subscribe((state) => {
      this.renderState(state);
    });
  }

  private renderState(state: AdminAudioState): void {
    const usedMb = formatMegabytes(state.storageUsageBytes);
    const maxMb = formatMegabytes(state.maxStorageBytes);
    const percent =
      state.maxStorageBytes > 0
        ? Math.min(
            PERCENT_MAX,
            Math.round(
              (state.storageUsageBytes / state.maxStorageBytes) * PERCENT_MAX,
            ),
          )
        : 0;

    if (this.quotaLabelEl) {
      this.quotaLabelEl.textContent = `${usedMb} MB / ${maxMb} MB (${percent}%)`;
    }
    if (this.quotaFillEl) {
      this.quotaFillEl.style.width = `${percent}%`;
    }

    if (this.roomSelectEl) {
      this.roomSelectEl.value = state.selectedRoomId;
    }
    if (this.modeSelectEl) {
      this.modeSelectEl.value = state.playbackMode;
    }

    this.syncBannersFn?.(state.error, state.successMessage);
    this.syncProgressFn?.(state.uploadProgress);

    if (this.submitBtnEl) {
      this.submitBtnEl.disabled = state.isUploading;
      this.submitBtnEl.textContent = state.isUploading
        ? ADMIN_UI_TEXT.AUDIO_UPLOADING_BTN
        : ADMIN_UI_TEXT.AUDIO_UPLOAD_BTN;
    }

    if (state.selectedRoomId !== this.lastRoomId) {
      this.lastRoomId = state.selectedRoomId;
      this.currentPage = 1;
    }

    const countUnit =
      state.tracks.length === 1
        ? ADMIN_UI_TEXT.AUDIO_LIST_COUNT_SINGULAR
        : ADMIN_UI_TEXT.AUDIO_LIST_COUNT_PLURAL;
    this.setAudioContextHeaderFn?.(
      `${ADMIN_UI_TEXT.AUDIO_LIST_HEADING_PREFIX}${ROOM_TITLES[state.selectedRoomId]}`,
      `${state.tracks.length}${countUnit}`,
    );

    this.renderTrackList(state);
  }

  private clearCardCleanups(): void {
    for (const cleanup of this.cardCleanupFns) {
      cleanup();
    }
    this.cardCleanupFns = [];
  }

  private renderTrackList(state: AdminAudioState): void {
    this.clearCardCleanups();
    if (!this.listEl) {
      return;
    }
    if (state.isLoading) {
      this.syncPaginationFn?.(1, 1);
      this.listEl.replaceChildren(
        createListLoadingSkeleton("audio", ADMIN_UI_TEXT.AUDIO_LOADING),
      );
      return;
    }
    if (state.tracks.length === 0) {
      this.currentPage = 1;
      this.syncPaginationFn?.(1, 1);
      const emptyMsg = document.createElement("p");
      emptyMsg.textContent =
        state.selectedRoomId === RoomId.LOBBY
          ? ADMIN_UI_TEXT.AUDIO_LOBBY_EMPTY
          : ADMIN_UI_TEXT.AUDIO_EMPTY_PLAYLIST;
      this.listEl.replaceChildren(emptyMsg);
      return;
    }

    const sorted = [...state.tracks].sort((a, b) => a.sortOrder - b.sortOrder);
    const { page, totalPages, startIndex, pageItems } = paginateSlice(
      sorted,
      this.currentPage,
      ADMIN_AUDIO_LIMITS.LIST_PAGE_SIZE,
    );
    this.currentPage = page;
    this.syncPaginationFn?.(page, totalPages);

    const cards = pageItems.map((track, idx) =>
      this.buildTrackCard(
        track,
        startIndex + idx === 0,
        startIndex + idx === sorted.length - 1,
      ),
    );
    this.listEl.replaceChildren(...cards);
  }

  private buildTrackCard(
    track: AdminAudioTrackRecord,
    isFirst: boolean,
    isLast: boolean,
  ): HTMLElement {
    const isEditing = this.editingTrackId === track.id;
    const card = document.createElement("article");
    card.className = isEditing
      ? `${ADMIN_UI_CLASSES.MEDIA_ITEM_CARD} ${ADMIN_UI_CLASSES.AUDIO_TRACK_CARD} ${ADMIN_UI_CLASSES.MEDIA_ITEM_EDITING}`
      : `${ADMIN_UI_CLASSES.MEDIA_ITEM_CARD} ${ADMIN_UI_CLASSES.AUDIO_TRACK_CARD}`;
    card.setAttribute("data-track-id", track.id);

    const preview = document.createElement("audio");
    preview.controls = true;
    preview.preload = "none";
    preview.className = ADMIN_UI_CLASSES.AUDIO_PLAYER_PREVIEW;
    preview.src = track.mediaUrl;

    const info = document.createElement("div");
    info.className = "cv-admin-media-item-info";

    const titleEl = document.createElement("strong");
    const durationLabel = formatDuration(track.durationMs);
    titleEl.textContent = durationLabel
      ? `${track.title} (${durationLabel})`
      : track.title;

    const mimeChip = document.createElement("span");
    mimeChip.className = ADMIN_UI_CLASSES.MEDIA_FORMAT_CHIP;
    mimeChip.textContent = getFriendlyAudioFormatLabel(track.mimeType);
    info.append(titleEl, mimeChip);

    const artistCredit = (track.artistCredit ?? "").trim();
    if (artistCredit.length > 0) {
      const creditEl = document.createElement("span");
      creditEl.textContent = `${ADMIN_UI_TEXT.AUDIO_CREDIT_PREFIX}${artistCredit}`;
      info.appendChild(creditEl);
    }
    const licenseNote = (track.licenseNote ?? "").trim();
    if (licenseNote.length > 0) {
      const licenseEl = document.createElement("span");
      licenseEl.textContent = `${ADMIN_UI_TEXT.AUDIO_LICENSE_PREFIX}${licenseNote}`;
      info.appendChild(licenseEl);
    }

    const actions = createItemActionMenu({
      itemId: track.id,
      isFirst,
      isLast,
      isConfirmingDelete: this.confirmingDeleteId === track.id,
      actionAttr: "data-audio-action",
      idAttr: "data-track-id",
      onMoveUp: () => {
        void this.store.moveTrack(track.id, "up");
      },
      onMoveDown: () => {
        void this.store.moveTrack(track.id, "down");
      },
      onDownload: () => {
        void this.store.requestDownload(track.id);
      },
      onEdit: () => {
        this.confirmingDeleteId = null;
        this.editingTrackId = this.editingTrackId === track.id ? null : track.id;
        this.renderTrackList(this.store.getState());
      },
      deletePromptText: ADMIN_UI_TEXT.AUDIO_DELETE_CONFIRM_PROMPT,
      onRequestDelete: () => {
        this.confirmingDeleteId = track.id;
        this.renderTrackList(this.store.getState());
      },
      onConfirmDelete: () => {
        this.confirmingDeleteId = null;
        void this.store.deleteTrack(track.id);
      },
      onCancelDelete: () => {
        this.confirmingDeleteId = null;
        this.renderTrackList(this.store.getState());
      },
      onCleanup: (fn) => {
        this.cardCleanupFns.push(fn);
      },
    });
    card.append(preview, info, actions);

    if (this.editingTrackId === track.id) {
      card.appendChild(this.buildInlineEditForm(track));
    }

    return card;
  }

  private buildInlineEditForm(track: AdminAudioTrackRecord): HTMLFormElement {
    const form = document.createElement("form");
    form.className = ADMIN_UI_CLASSES.MEDIA_EDIT_FORM;
    form.noValidate = true;

    const titleInput = document.createElement("input");
    titleInput.type = "text";
    titleInput.value = track.title;
    titleInput.placeholder = ADMIN_UI_TEXT.AUDIO_TITLE_PLACEHOLDER;
    titleInput.required = true;
    titleInput.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    const titleField = createCounterField({
      id: `cv-audio-edit-title-${track.id}`,
      labelText: ADMIN_UI_TEXT.AUDIO_TITLE_LABEL,
      input: titleInput,
      counterAttrName: "data-audio-counter",
      counterAttrValue: "edit-title",
      maxLength: ADMIN_AUDIO_LIMITS.MAX_TITLE_LENGTH,
    });

    const creditInput = document.createElement("input");
    creditInput.type = "text";
    creditInput.value = track.artistCredit ?? "";
    creditInput.placeholder = ADMIN_UI_TEXT.AUDIO_CREDIT_PLACEHOLDER;
    creditInput.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    const creditField = createCounterField({
      id: `cv-audio-edit-credit-${track.id}`,
      labelText: ADMIN_UI_TEXT.AUDIO_CREDIT_LABEL,
      input: creditInput,
      counterAttrName: "data-audio-counter",
      counterAttrValue: "edit-artistCredit",
      maxLength: ADMIN_AUDIO_LIMITS.MAX_CREDIT_LENGTH,
    });

    const licenseInput = document.createElement("input");
    licenseInput.type = "text";
    licenseInput.value = track.licenseNote ?? "";
    licenseInput.placeholder = ADMIN_UI_TEXT.AUDIO_LICENSE_PLACEHOLDER;
    licenseInput.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    const licenseField = createCounterField({
      id: `cv-audio-edit-license-${track.id}`,
      labelText: ADMIN_UI_TEXT.AUDIO_LICENSE_LABEL,
      input: licenseInput,
      counterAttrName: "data-audio-counter",
      counterAttrValue: "edit-licenseNote",
      maxLength: ADMIN_AUDIO_LIMITS.MAX_LICENSE_LENGTH,
      fullWidth: true,
    });

    const editInlineError = createInlineErrorBanner();
    titleInput.addEventListener("input", () => editInlineError.setError(null));

    const editActions = document.createElement("div");
    editActions.className = `${ADMIN_UI_CLASSES.MEDIA_ITEM_ACTIONS} ${ADMIN_UI_CLASSES.MEDIA_FORM_FULL}`;

    const saveBtn = document.createElement("button");
    saveBtn.type = "submit";
    saveBtn.className = "cv-btn cv-btn--primary cv-admin-btn-inline";
    saveBtn.textContent = ADMIN_UI_TEXT.MEDIA_SAVE_BTN;

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = ADMIN_UI_CLASSES.BUTTON_INLINE;
    cancelBtn.textContent = ADMIN_UI_TEXT.MEDIA_CANCEL_BTN;
    cancelBtn.addEventListener("click", () => {
      this.editingTrackId = null;
      this.renderTrackList(this.store.getState());
    });

    editActions.append(cancelBtn, saveBtn);

    form.append(
      createInlineEditHeader(ADMIN_UI_TEXT.AUDIO_EDIT_FORM_HEADING),
      titleField.wrapper,
      creditField.wrapper,
      licenseField.wrapper,
      editInlineError.element,
      editActions,
    );

    form.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        this.editingTrackId = null;
        this.renderTrackList(this.store.getState());
      }
    });

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!titleInput.value.trim()) {
        editInlineError.setError(ADMIN_UI_TEXT.AUDIO_MISSING_TITLE_ERROR);
        return;
      }
      editInlineError.setError(null);
      saveBtn.disabled = true;
      void this.store
        .updateTrackMetadata({
          id: track.id,
          title: titleInput.value,
          artistCredit: creditInput.value,
          licenseNote: licenseInput.value,
        })
        .then((ok) => {
          saveBtn.disabled = false;
          if (ok) {
            this.editingTrackId = null;
            this.renderTrackList(this.store.getState());
          }
        });
    });

    return form;
  }

  public unmount(): void {
    this.clearCardCleanups();
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    if (this.container) {
      this.container.remove();
      this.container = null;
    }
    this.quotaLabelEl = null;
    this.quotaFillEl = null;
    this.roomSelectEl = null;
    this.modeSelectEl = null;
    this.syncProgressFn = null;
    this.syncBannersFn = null;
    this.submitBtnEl = null;
    this.listEl = null;
    this.setAudioContextHeaderFn = null;
    this.syncPaginationFn = null;
    this.editingTrackId = null;
    this.confirmingDeleteId = null;
    this.currentPage = 1;
    this.lastRoomId = null;
  }
}

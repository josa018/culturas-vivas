import {
  ADMIN_AUDIO_LIMITS,
  ADMIN_UI_CLASSES,
  ADMIN_UI_TEXT,
} from "../constants";
import type {
  AdminAudioTrackRecord,
  UpdateAudioTrackMetadataInput,
} from "../audio-store";
import {
  createCounterField,
  createInlineEditHeader,
  createInlineErrorBanner,
  createItemActionMenu,
} from "./admin-form-helpers";

const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;

export function formatDuration(durationMs: number | null): string | null {
  if (durationMs === null || !Number.isFinite(durationMs) || durationMs <= 0) {
    return null;
  }
  const totalSeconds = Math.round(durationMs / MS_PER_SECOND);
  const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
  const seconds = totalSeconds % SECONDS_PER_MINUTE;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function getFriendlyAudioFormatLabel(mimeType: string): string {
  return mimeType.toLowerCase().includes("mp4")
    ? ADMIN_UI_TEXT.AUDIO_FORMAT_M4A
    : ADMIN_UI_TEXT.AUDIO_FORMAT_MP3;
}

export interface PlaylistInlineEditFormOptions {
  readonly track: AdminAudioTrackRecord;
  readonly onSave: (input: UpdateAudioTrackMetadataInput) => Promise<boolean>;
  readonly onCancel: () => void;
  readonly onSaved: () => void;
}

export function createPlaylistInlineEditForm(
  options: PlaylistInlineEditFormOptions,
): HTMLFormElement {
  const { track } = options;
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
  cancelBtn.addEventListener("click", options.onCancel);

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
      options.onCancel();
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
    void options
      .onSave({
        id: track.id,
        title: titleInput.value,
        artistCredit: creditInput.value,
        licenseNote: licenseInput.value,
      })
      .then((ok) => {
        saveBtn.disabled = false;
        if (ok) {
          options.onSaved();
        }
      });
  });

  return form;
}

export interface PlaylistTrackCardOptions {
  readonly track: AdminAudioTrackRecord;
  readonly isFirst: boolean;
  readonly isLast: boolean;
  readonly isEditing: boolean;
  readonly isConfirmingDelete: boolean;
  readonly onMoveUp: () => void;
  readonly onMoveDown: () => void;
  readonly onDownload: () => void;
  readonly onToggleEdit: () => void;
  readonly onRequestDelete: () => void;
  readonly onConfirmDelete: () => void;
  readonly onCancelDelete: () => void;
  readonly onSaveEdit: (input: UpdateAudioTrackMetadataInput) => Promise<boolean>;
  readonly onCancelEdit: () => void;
  readonly onEditComplete: () => void;
  readonly onCleanup: (cleanup: () => void) => void;
}

export function createPlaylistTrackCard(
  options: PlaylistTrackCardOptions,
): HTMLElement {
  const { track, isEditing } = options;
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
    isFirst: options.isFirst,
    isLast: options.isLast,
    isConfirmingDelete: options.isConfirmingDelete,
    actionAttr: "data-audio-action",
    idAttr: "data-track-id",
    onMoveUp: options.onMoveUp,
    onMoveDown: options.onMoveDown,
    onDownload: options.onDownload,
    onEdit: options.onToggleEdit,
    deletePromptText: ADMIN_UI_TEXT.AUDIO_DELETE_CONFIRM_PROMPT,
    onRequestDelete: options.onRequestDelete,
    onConfirmDelete: options.onConfirmDelete,
    onCancelDelete: options.onCancelDelete,
    onCleanup: options.onCleanup,
  });
  card.append(preview, info, actions);

  if (isEditing) {
    card.appendChild(
      createPlaylistInlineEditForm({
        track,
        onSave: options.onSaveEdit,
        onCancel: options.onCancelEdit,
        onSaved: options.onEditComplete,
      }),
    );
  }

  return card;
}

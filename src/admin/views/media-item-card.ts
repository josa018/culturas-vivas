import { ExhibitMediaType } from "../../experience/constants";
import {
  isHalfSbsMediaType,
  isVideoMediaType,
  type StandMediaType,
} from "../../experience/media-types";
import {
  ADMIN_MEDIA_LIMITS,
  ADMIN_UI_CLASSES,
  ADMIN_UI_TEXT,
} from "../constants";
import type {
  AdminMediaItemRecord,
  ItemSuccessFeedback,
  UpdateMediaMetadataInput,
} from "../media-store";
import {
  createCounterField,
  createInlineEditHeader,
  createInlineErrorBanner,
  createItemActionMenu,
  createLabeledField,
  createModernFileInput,
} from "./admin-form-helpers";

export const ADMIN_MEDIA_FORMAT = {
  STANDARD_2D: "2D",
  HALF_SBS: "SBS",
} as const;

export function resolveMediaKind(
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

export function getFriendlyMediaTypeLabel(mediaType: StandMediaType): string {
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

export interface MediaInlineEditFormOptions {
  readonly item: AdminMediaItemRecord;
  readonly onSave: (input: UpdateMediaMetadataInput) => Promise<boolean>;
  readonly onReplacePoster: (id: string, posterFile: Blob) => Promise<boolean>;
  readonly onCancel: () => void;
  readonly onEditComplete: () => void;
}

export function createMediaInlineEditForm(
  options: MediaInlineEditFormOptions,
): HTMLFormElement {
  const { item } = options;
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
  cancelBtn.addEventListener("click", options.onCancel);

  const saveBtn = document.createElement("button");
  saveBtn.type = "submit";
  saveBtn.className = "cv-btn cv-btn--primary cv-admin-btn-inline";
  saveBtn.textContent = ADMIN_UI_TEXT.MEDIA_SAVE_BTN;
  saveBtn.setAttribute("data-action", "save-edit");

  editActions.append(cancelBtn, saveBtn);

  form.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      options.onCancel();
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
    void options
      .onSave({
        id: item.id,
        title: cleanTitle,
        creatorName: creatorInput.value.trim(),
        description: descInput.value.trim(),
        mediaKind: nextKind,
      })
      .then((ok) => {
        saveBtn.disabled = false;
        if (ok) {
          options.onEditComplete();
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
      void options.onReplacePoster(item.id, posterFile).then((ok) => {
        replacePosterBtn.disabled = false;
        if (ok) {
          options.onEditComplete();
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

export interface MediaItemCardOptions {
  readonly item: AdminMediaItemRecord;
  readonly isFirst: boolean;
  readonly isLast: boolean;
  readonly isEditing: boolean;
  readonly isConfirmingDelete: boolean;
  readonly itemSuccess: ItemSuccessFeedback | null;
  readonly onMoveUp: () => void;
  readonly onMoveDown: () => void;
  readonly onDownload: () => void;
  readonly onToggleEdit: () => void;
  readonly onRequestDelete: () => void;
  readonly onConfirmDelete: () => void;
  readonly onCancelDelete: () => void;
  readonly onSaveEdit: (input: UpdateMediaMetadataInput) => Promise<boolean>;
  readonly onReplacePoster: (id: string, posterFile: Blob) => Promise<boolean>;
  readonly onCancelEdit: () => void;
  readonly onEditComplete: () => void;
  readonly onCleanup: (cleanup: () => void) => void;
}

export function createMediaItemCard(
  options: MediaItemCardOptions,
): HTMLElement {
  const { item, isEditing } = options;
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
    isFirst: options.isFirst,
    isLast: options.isLast,
    isConfirmingDelete: options.isConfirmingDelete,
    actionAttr: "data-action",
    onMoveUp: options.onMoveUp,
    onMoveDown: options.onMoveDown,
    onDownload: options.onDownload,
    onEdit: options.onToggleEdit,
    deletePromptText: ADMIN_UI_TEXT.MEDIA_DELETE_CONFIRM_PROMPT,
    onRequestDelete: options.onRequestDelete,
    onConfirmDelete: options.onConfirmDelete,
    onCancelDelete: options.onCancelDelete,
    onCleanup: options.onCleanup,
  });
  card.append(thumb, info, actions);

  if (options.itemSuccess && options.itemSuccess.itemId === item.id) {
    const itemBanner = document.createElement("p");
    itemBanner.className = `${ADMIN_UI_CLASSES.SUCCESS_CONTAINER} ${ADMIN_UI_CLASSES.SUCCESS_TEXT} ${ADMIN_UI_CLASSES.ITEM_SUCCESS_BANNER}`;
    itemBanner.setAttribute("role", "status");
    itemBanner.setAttribute("data-item-success", "true");
    itemBanner.textContent = options.itemSuccess.message;
    card.appendChild(itemBanner);
  }

  if (isEditing) {
    card.appendChild(
      createMediaInlineEditForm({
        item,
        onSave: options.onSaveEdit,
        onReplacePoster: options.onReplacePoster,
        onCancel: options.onCancelEdit,
        onEditComplete: options.onEditComplete,
      }),
    );
  }

  return card;
}

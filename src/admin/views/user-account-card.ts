import {
  ADMIN_PERMISSIONS,
  normalizePermissionsList,
  type AdminPermission,
} from "../../shared/admin-permissions";
import {
  ADMIN_USERS_LIMITS,
  ADMIN_UI_CLASSES,
  ADMIN_UI_TEXT,
} from "../constants";
import type { AdminAccountRecord, UpdateAdminUserInput } from "../users-store";
import {
  createInlineDeleteControls,
  createInlineErrorBanner,
  createLabeledField,
  createOverflowMenu,
} from "./admin-form-helpers";
import {
  PERMISSION_LABELS,
  formatMuseumTimestamp,
} from "./audit-logs-panel";

export type UserCardMode =
  | { readonly kind: "idle" }
  | { readonly kind: "edit-perms"; readonly userId: number }
  | { readonly kind: "reset-password"; readonly userId: number }
  | { readonly kind: "confirm-status"; readonly userId: number };

export interface UserAccountCardOptions {
  readonly user: AdminAccountRecord;
  readonly isSelf: boolean;
  readonly submitting: boolean;
  readonly activeCardMode: UserCardMode;
  readonly onSetMode: (mode: UserCardMode) => void;
  readonly onUpdateUser: (input: UpdateAdminUserInput) => Promise<boolean>;
  readonly onActionSucceeded: () => void;
  readonly onCleanup: (cleanup: () => void) => void;
}

export function createEditPermissionsPanel(options: {
  readonly user: AdminAccountRecord;
  readonly isSelf: boolean;
  readonly submitting: boolean;
  readonly onSave: (permissions: AdminPermission[]) => Promise<boolean>;
  readonly onCancel: () => void;
  readonly onSaved: () => void;
}): HTMLElement {
  const { user, isSelf, submitting } = options;
  const panel = document.createElement("div");
  panel.className = ADMIN_UI_CLASSES.USER_INLINE_PANEL;
  panel.setAttribute("data-user-edit-panel", String(user.id));

  const permsGroup = document.createElement("div");
  permsGroup.className = `${ADMIN_UI_CLASSES.USERS_PERMS_GROUP} ${ADMIN_UI_CLASSES.MEDIA_FORM_FULL}`;
  const rowCheckboxes = new Map<AdminPermission, HTMLInputElement>();
  const activePermSet = new Set(user.permissions);

  for (const perm of ADMIN_PERMISSIONS) {
    const label = document.createElement("label");
    label.className = ADMIN_UI_CLASSES.USERS_PERM_CHECK_LABEL;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = ADMIN_UI_CLASSES.SURVEY_CHECKBOX;
    checkbox.value = perm;
    checkbox.checked = activePermSet.has(perm);
    checkbox.setAttribute("data-user-perm", perm);
    if (isSelf && perm === "users") {
      checkbox.disabled = true;
      label.title = ADMIN_UI_TEXT.USERS_SELF_LOCK_TITLE;
    }
    rowCheckboxes.set(perm, checkbox);

    const span = document.createElement("span");
    span.textContent = PERMISSION_LABELS[perm];
    label.append(checkbox, span);
    permsGroup.appendChild(label);
  }

  const panelError = createInlineErrorBanner();
  for (const checkbox of rowCheckboxes.values()) {
    checkbox.addEventListener("change", () => panelError.setError(null));
  }

  const actions = document.createElement("div");
  actions.className = `${ADMIN_UI_CLASSES.USER_INLINE_ACTIONS} ${ADMIN_UI_CLASSES.MEDIA_FORM_FULL}`;

  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = ADMIN_UI_CLASSES.USER_SAVE_BTN;
  saveBtn.textContent = ADMIN_UI_TEXT.USERS_SAVE_PERMS_BTN;
  saveBtn.disabled = submitting;
  saveBtn.setAttribute("data-user-action", "save-perms");
  saveBtn.addEventListener("click", () => {
    const nextPerms = normalizePermissionsList(
      Array.from(rowCheckboxes.entries())
        .filter(([, cb]) => cb.checked)
        .map(([perm]) => perm),
    );
    if (nextPerms.length === 0) {
      panelError.setError(ADMIN_UI_TEXT.USERS_NO_PERMISSIONS_ERROR);
      return;
    }
    panelError.setError(null);
    void options.onSave(nextPerms).then((ok) => {
      if (ok) {
        options.onSaved();
      }
    });
  });

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = ADMIN_UI_CLASSES.BUTTON_INLINE;
  cancelBtn.textContent = ADMIN_UI_TEXT.MEDIA_CANCEL_BTN;
  cancelBtn.setAttribute("data-user-action", "cancel-inline");
  cancelBtn.addEventListener("click", options.onCancel);

  actions.append(saveBtn, cancelBtn);
  panel.append(permsGroup, panelError.element, actions);
  return panel;
}

export function createResetPasswordPanel(options: {
  readonly user: AdminAccountRecord;
  readonly submitting: boolean;
  readonly onReset: (password: string) => Promise<boolean>;
  readonly onCancel: () => void;
  readonly onSaved: () => void;
}): HTMLElement {
  const { user, submitting } = options;
  const panel = document.createElement("div");
  panel.className = ADMIN_UI_CLASSES.USER_INLINE_PANEL;
  panel.setAttribute("data-user-reset-panel", String(user.id));

  const resetInput = document.createElement("input");
  resetInput.type = "password";
  resetInput.className = ADMIN_UI_CLASSES.INPUT_TEXT;
  resetInput.placeholder = ADMIN_UI_TEXT.USERS_RESET_PASS_PLACEHOLDER;
  resetInput.setAttribute(
    "aria-label",
    `${ADMIN_UI_TEXT.USERS_RESET_PASS_ARIA}${user.username}`,
  );
  resetInput.minLength = ADMIN_USERS_LIMITS.MIN_PASSWORD_LENGTH;
  resetInput.setAttribute("data-user-reset-password", "true");

  const field = createLabeledField({
    id: `cv-user-reset-${user.id}`,
    labelText: ADMIN_UI_TEXT.USERS_RESET_PASS_LABEL,
    control: resetInput,
    fullWidth: true,
  });

  const panelError = createInlineErrorBanner();
  resetInput.addEventListener("input", () => panelError.setError(null));

  const actions = document.createElement("div");
  actions.className = `${ADMIN_UI_CLASSES.USER_INLINE_ACTIONS} ${ADMIN_UI_CLASSES.MEDIA_FORM_FULL}`;

  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = ADMIN_UI_CLASSES.USER_SAVE_BTN;
  saveBtn.textContent = ADMIN_UI_TEXT.USERS_RESET_PASS_BTN;
  saveBtn.disabled = submitting;
  saveBtn.setAttribute("data-user-action", "reset-password");
  saveBtn.addEventListener("click", () => {
    const newPassword = resetInput.value;
    if (newPassword.length < ADMIN_USERS_LIMITS.MIN_PASSWORD_LENGTH) {
      panelError.setError(ADMIN_UI_TEXT.USERS_SHORT_PASSWORD_ERROR);
      return;
    }
    panelError.setError(null);
    void options.onReset(newPassword).then((ok) => {
      if (ok) {
        options.onSaved();
      }
    });
  });

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = ADMIN_UI_CLASSES.BUTTON_INLINE;
  cancelBtn.textContent = ADMIN_UI_TEXT.MEDIA_CANCEL_BTN;
  cancelBtn.setAttribute("data-user-action", "cancel-inline");
  cancelBtn.addEventListener("click", options.onCancel);

  actions.append(saveBtn, cancelBtn);
  panel.append(field, panelError.element, actions);
  return panel;
}

export function createUserAccountCard(
  options: UserAccountCardOptions,
): HTMLElement {
  const { user, isSelf, submitting, activeCardMode } = options;
  const isConfirmingStatus =
    activeCardMode.kind === "confirm-status" &&
    activeCardMode.userId === user.id;
  const isEditingPerms =
    activeCardMode.kind === "edit-perms" && activeCardMode.userId === user.id;
  const isResettingPass =
    activeCardMode.kind === "reset-password" &&
    activeCardMode.userId === user.id;

  const card = document.createElement("article");
  card.className = user.isActive
    ? ADMIN_UI_CLASSES.USER_CARD
    : `${ADMIN_UI_CLASSES.USER_CARD} ${ADMIN_UI_CLASSES.USER_CARD_INACTIVE}`;
  card.setAttribute("data-user-row", String(user.id));

  const mainRow = document.createElement("div");
  mainRow.className = ADMIN_UI_CLASSES.USER_CARD_MAIN;

  const identity = document.createElement("div");
  identity.className = ADMIN_UI_CLASSES.USER_IDENTITY;

  const titleRow = document.createElement("div");
  titleRow.className = ADMIN_UI_CLASSES.USER_TITLE_ROW;

  const nameEl = document.createElement("strong");
  nameEl.className = ADMIN_UI_CLASSES.USER_NAME;
  nameEl.textContent = user.username;

  const statusBadge = document.createElement("span");
  statusBadge.className = `${ADMIN_UI_CLASSES.USER_STATUS_BADGE} ${
    user.isActive
      ? ADMIN_UI_CLASSES.USER_STATUS_ACTIVE
      : ADMIN_UI_CLASSES.USER_STATUS_INACTIVE
  }`;
  statusBadge.textContent = user.isActive
    ? ADMIN_UI_TEXT.USERS_STATUS_ACTIVE
    : ADMIN_UI_TEXT.USERS_STATUS_INACTIVE;

  titleRow.append(nameEl, statusBadge);

  if (isSelf) {
    const selfBadge = document.createElement("span");
    selfBadge.className = ADMIN_UI_CLASSES.MEDIA_FORMAT_CHIP;
    selfBadge.textContent = ADMIN_UI_TEXT.USERS_SELF_BADGE;
    titleRow.appendChild(selfBadge);
  }

  const permsSummary = document.createElement("span");
  permsSummary.className = ADMIN_UI_CLASSES.USER_PERMS_SUMMARY;
  permsSummary.textContent =
    user.permissions.length > 0
      ? user.permissions
          .map((perm) => PERMISSION_LABELS[perm] ?? perm)
          .join(" · ")
      : ADMIN_UI_TEXT.FEEDBACK_EMPTY;

  const metaEl = document.createElement("span");
  metaEl.className = ADMIN_UI_CLASSES.USER_META;
  metaEl.textContent = user.lastLoginAt
    ? `${ADMIN_UI_TEXT.USERS_LAST_LOGIN_PREFIX}${formatMuseumTimestamp(user.lastLoginAt)}`
    : ADMIN_UI_TEXT.USERS_LAST_LOGIN_NEVER;

  identity.append(titleRow, permsSummary, metaEl);

  const actionsCol = document.createElement("div");
  actionsCol.className = ADMIN_UI_CLASSES.MEDIA_ITEM_ACTIONS;

  if (isConfirmingStatus) {
    actionsCol.appendChild(
      createInlineDeleteControls({
        itemId: String(user.id),
        isConfirming: true,
        actionAttr: "data-user-action",
        idAttr: "data-user-id",
        promptText: user.isActive
          ? ADMIN_UI_TEXT.USERS_DEACTIVATE_PROMPT
          : ADMIN_UI_TEXT.USERS_ACTIVATE_PROMPT,
        deleteLabel: user.isActive
          ? ADMIN_UI_TEXT.USERS_DEACTIVATE_BTN
          : ADMIN_UI_TEXT.USERS_ACTIVATE_BTN,
        confirmLabel: user.isActive
          ? ADMIN_UI_TEXT.USERS_DEACTIVATE_BTN
          : ADMIN_UI_TEXT.USERS_ACTIVATE_BTN,
        cancelLabel: ADMIN_UI_TEXT.MEDIA_CANCEL_BTN,
        onRequestConfirm: () => {},
        onConfirm: () => {
          options.onSetMode({ kind: "idle" });
          void options
            .onUpdateUser({ id: user.id, isActive: !user.isActive })
            .then((ok) => {
              if (ok) {
                options.onActionSucceeded();
              }
            });
        },
        onCancel: () => {
          options.onSetMode({ kind: "idle" });
        },
      }),
    );
  } else {
    actionsCol.appendChild(
      createOverflowMenu({
        itemId: String(user.id),
        actionAttr: "data-user-action",
        idAttr: "data-user-id",
        onCleanup: options.onCleanup,
        items: [
          {
            label: ADMIN_UI_TEXT.USERS_EDIT_PERMS_MENU_BTN,
            icon: "edit",
            action: "open-edit-perms",
            onClick: () =>
              options.onSetMode({ kind: "edit-perms", userId: user.id }),
          },
          {
            label: ADMIN_UI_TEXT.USERS_RESET_PASS_MENU_BTN,
            icon: "key",
            action: "open-reset-password",
            onClick: () =>
              options.onSetMode({ kind: "reset-password", userId: user.id }),
          },
          {
            label: user.isActive
              ? ADMIN_UI_TEXT.USERS_DEACTIVATE_BTN
              : ADMIN_UI_TEXT.USERS_ACTIVATE_BTN,
            icon: "power",
            action: "toggle-status",
            danger: user.isActive,
            disabled: submitting || isSelf,
            title: isSelf ? ADMIN_UI_TEXT.USERS_SELF_LOCK_TITLE : undefined,
            onClick: () =>
              options.onSetMode({ kind: "confirm-status", userId: user.id }),
          },
        ],
      }),
    );
  }

  mainRow.append(identity, actionsCol);
  card.appendChild(mainRow);

  if (isEditingPerms) {
    card.appendChild(
      createEditPermissionsPanel({
        user,
        isSelf,
        submitting,
        onSave: (permissions) =>
          options.onUpdateUser({ id: user.id, permissions }),
        onCancel: () => options.onSetMode({ kind: "idle" }),
        onSaved: () => {
          options.onSetMode({ kind: "idle" });
          options.onActionSucceeded();
        },
      }),
    );
  } else if (isResettingPass) {
    card.appendChild(
      createResetPasswordPanel({
        user,
        submitting,
        onReset: (password) => options.onUpdateUser({ id: user.id, password }),
        onCancel: () => options.onSetMode({ kind: "idle" }),
        onSaved: () => {
          options.onSetMode({ kind: "idle" });
          options.onActionSucceeded();
        },
      }),
    );
  }

  return card;
}

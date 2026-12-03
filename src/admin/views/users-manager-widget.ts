import {
  ADMIN_PERMISSIONS,
  ROLE_DEFAULT_PERMISSIONS,
  normalizePermissionsList,
  type AdminPermission,
} from "../../shared/admin-permissions";
import { ADMIN_USERS_LIMITS, ADMIN_UI_CLASSES, ADMIN_UI_TEXT } from "../constants";
import {
  AdminUsersStore,
  type AdminAccountRecord,
  type AdminAuditLogRecord,
  type AdminUsersState,
} from "../users-store";
import {
  createFormSectionGroup,
  createInlineDeleteControls,
  createInlineErrorBanner,
  createLabeledField,
  createListContextHeader,
  createListLoadingSkeleton,
  createListPaginationBar,
  createOverflowMenu,
  createStatusBanners,
} from "./admin-form-helpers";

const MUSEUM_UTC_OFFSET_MS = -7 * 3_600_000;
const SPANISH_MONTH_ABBR = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
] as const;

const PERMISSION_LABELS: Readonly<Record<AdminPermission, string>> = {
  telemetry: ADMIN_UI_TEXT.USER_PERM_TELEMETRY,
  media: ADMIN_UI_TEXT.USER_PERM_MEDIA,
  audio: ADMIN_UI_TEXT.USER_PERM_AUDIO,
  users: ADMIN_UI_TEXT.USER_PERM_USERS,
};

const DANGER_AUDIT_ACTIONS = new Set([
  "LOGIN_FAILED",
  "MEDIA_DELETE",
  "PORTAL_COVER_DELETE",
  "AUDIO_TRACK_DELETE",
]);

const SUCCESS_AUDIT_ACTIONS = new Set([
  "LOGIN_SUCCESS",
  "USER_CREATE",
  "MEDIA_CREATE",
  "AUDIO_TRACK_CREATE",
]);

const FAILURE_REASON_LABELS: Readonly<Record<string, string>> = {
  unknown_user: "Usuario no encontrado",
  invalid_password: "Contraseña incorrecta",
  account_inactive: "Cuenta desactivada",
};

function formatMuseumTimestamp(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return trimmed;
  }
  const isoCandidate = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)
    ? `${trimmed.replace(" ", "T")}Z`
    : trimmed;
  const parsedMs = Date.parse(isoCandidate);
  if (!Number.isFinite(parsedMs)) {
    return trimmed;
  }
  const shifted = new Date(parsedMs + MUSEUM_UTC_OFFSET_MS);
  const day = shifted.getUTCDate();
  const month = SPANISH_MONTH_ABBR[shifted.getUTCMonth()] ?? "";
  const hours = String(shifted.getUTCHours()).padStart(2, "0");
  const minutes = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${day} ${month} ${hours}:${minutes}`;
}

function formatAuditTarget(entry: AdminAuditLogRecord): string {
  const targetLabels = ADMIN_UI_TEXT.AUDIT_TARGET_LABELS as Record<
    string,
    string
  >;
  const typeLabel = entry.targetType
    ? (targetLabels[entry.targetType] ?? entry.targetType)
    : "";
  if (typeLabel && entry.targetId) {
    return `${typeLabel} #${entry.targetId}`;
  }
  return entry.targetId || typeLabel || ADMIN_UI_TEXT.FEEDBACK_EMPTY;
}

function formatAuditDetails(entry: AdminAuditLogRecord): string {
  if (!entry.details) {
    return ADMIN_UI_TEXT.FEEDBACK_EMPTY;
  }
  const parts: string[] = [];
  const d = entry.details;

  if (typeof d.username === "string") {
    parts.push(d.username);
  }
  if (typeof d.title === "string" && d.title.trim().length > 0) {
    parts.push(`"${d.title}"`);
  }
  if (typeof d.roomId === "string") {
    const stand = typeof d.standId === "string" ? `/${d.standId}` : "";
    parts.push(`${d.roomId}${stand}`);
  }
  if (Array.isArray(d.permissions)) {
    const permNames = d.permissions
      .map((p) => PERMISSION_LABELS[p as AdminPermission] ?? String(p))
      .join(", ");
    if (permNames) {
      parts.push(permNames);
    }
  }
  if (typeof d.isActive === "boolean") {
    parts.push(
      d.isActive
        ? ADMIN_UI_TEXT.USERS_STATUS_ACTIVE
        : ADMIN_UI_TEXT.USERS_STATUS_INACTIVE,
    );
  }
  if (typeof d.playbackMode === "string") {
    parts.push(
      d.playbackMode === "SHUFFLE"
        ? ADMIN_UI_TEXT.AUDIO_MODE_SHUFFLE
        : ADMIN_UI_TEXT.AUDIO_MODE_SEQUENTIAL,
    );
  }
  if (typeof d.reorderCount === "number") {
    parts.push(`${d.reorderCount} elementos`);
  }
  if (typeof d.reason === "string") {
    parts.push(FAILURE_REASON_LABELS[d.reason] ?? d.reason);
  }

  return parts.length > 0 ? parts.join(" · ") : ADMIN_UI_TEXT.FEEDBACK_EMPTY;
}

type UserCardMode =
  | { readonly kind: "idle" }
  | { readonly kind: "edit-perms"; readonly userId: number }
  | { readonly kind: "reset-password"; readonly userId: number }
  | { readonly kind: "confirm-status"; readonly userId: number };

/**
 * Renders user account creation, permission/status management via overflow menus,
 * password resets, and filterable action audit logs under the `/admin` Usuarios tab.
 */
export class UsersManagerWidget {
  private readonly store: AdminUsersStore;
  private readonly getCurrentUserId: () => number | null;
  private container: HTMLElement | null = null;
  private unsubscribe: (() => void) | null = null;
  private syncBanners:
    | ((error: string | null, success: string | null) => void)
    | null = null;
  private setCreateFormError: ((message: string | null) => void) | null = null;
  private activeCardMode: UserCardMode = { kind: "idle" };
  private cardCleanupFns: Array<() => void> = [];

  private createFormEl: HTMLFormElement | null = null;
  private createUsernameInput: HTMLInputElement | null = null;
  private createPasswordInput: HTMLInputElement | null = null;
  private createSubmitBtn: HTMLButtonElement | null = null;
  private createPermCheckboxes = new Map<AdminPermission, HTMLInputElement>();

  private setListContext: ((titleText: string, countText: string) => void) | null =
    null;
  private usersListEl: HTMLElement | null = null;
  private auditActorInput: HTMLInputElement | null = null;
  private auditActionSelect: HTMLSelectElement | null = null;
  private auditClearBtn: HTMLButtonElement | null = null;
  private auditTbodyEl: HTMLElement | null = null;
  private syncAuditPagination: ((page: number, totalPages: number) => void) | null =
    null;

  constructor(
    store: AdminUsersStore,
    getCurrentUserId: () => number | null = () => null,
  ) {
    this.store = store;
    this.getCurrentUserId = getCurrentUserId;
  }

  public mount(parent: HTMLElement): void {
    if (this.container) {
      return;
    }

    const wrapper = document.createElement("div");
    wrapper.className = `${ADMIN_UI_CLASSES.GRID_LAYOUT} ${ADMIN_UI_CLASSES.USERS_WIDGET}`;

    const accountsCard = this.buildAccountsCard();
    const auditCard = this.buildAuditCard();
    wrapper.append(accountsCard, auditCard);

    parent.appendChild(wrapper);
    this.container = wrapper;

    this.render(this.store.getState());
    this.unsubscribe = this.store.subscribe((state) => {
      this.render(state);
    });
  }

  public unmount(): void {
    this.runCardCleanups();
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    if (this.container) {
      this.container.remove();
      this.container = null;
    }
    this.syncBanners = null;
    this.setCreateFormError = null;
    this.createFormEl = null;
    this.createUsernameInput = null;
    this.createPasswordInput = null;
    this.createSubmitBtn = null;
    this.createPermCheckboxes.clear();
    this.setListContext = null;
    this.usersListEl = null;
    this.auditActorInput = null;
    this.auditActionSelect = null;
    this.auditClearBtn = null;
    this.auditTbodyEl = null;
    this.syncAuditPagination = null;
    this.activeCardMode = { kind: "idle" };
  }

  private runCardCleanups(): void {
    for (const cleanup of this.cardCleanupFns) {
      cleanup();
    }
    this.cardCleanupFns = [];
  }

  private buildAccountsCard(): HTMLElement {
    const section = document.createElement("section");
    section.className = ADMIN_UI_CLASSES.MEDIA_WIDGET;

    const header = document.createElement("div");
    header.className = ADMIN_UI_CLASSES.CARD_HEADER;

    const titleGroup = document.createElement("div");
    titleGroup.className = ADMIN_UI_CLASSES.CARD_TITLE_GROUP;

    const title = document.createElement("h2");
    title.className = ADMIN_UI_CLASSES.CARD_TITLE;
    title.textContent = ADMIN_UI_TEXT.USERS_SECTION_TITLE;

    const subtitle = document.createElement("p");
    subtitle.className = ADMIN_UI_CLASSES.CARD_SUBTITLE;
    subtitle.textContent = ADMIN_UI_TEXT.USERS_SECTION_SUBTITLE;

    titleGroup.append(title, subtitle);
    header.appendChild(titleGroup);

    const banners = createStatusBanners({
      onDismissError: () => this.store.clearFeedback(),
      onDismissSuccess: () => this.store.clearFeedback(),
    });
    this.syncBanners = banners.syncBanners;

    const workspace = document.createElement("div");
    workspace.className = ADMIN_UI_CLASSES.SPLIT_WORKSPACE;

    const createForm = this.buildCreateUserForm();

    const listSection = document.createElement("div");
    listSection.className = ADMIN_UI_CLASSES.STAND_LIST_SECTION;

    const listContext = createListContextHeader({
      attrName: "data-users-list-header",
    });
    this.setListContext = listContext.setContext;

    const usersList = document.createElement("div");
    usersList.className = ADMIN_UI_CLASSES.USERS_LIST;
    usersList.setAttribute("data-users-list", "true");
    this.usersListEl = usersList;

    listSection.append(listContext.header, usersList);
    workspace.append(createForm, listSection);

    section.append(header, banners.toastRegion, workspace);
    return section;
  }

  private buildCreateUserForm(): HTMLFormElement {
    const form = document.createElement("form");
    form.className = `${ADMIN_UI_CLASSES.CARD} ${ADMIN_UI_CLASSES.MEDIA_FORM} ${ADMIN_UI_CLASSES.USERS_FORM}`;
    form.setAttribute("data-user-create-form", "true");
    form.noValidate = true;

    const usernameInput = document.createElement("input");
    usernameInput.type = "text";
    usernameInput.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    usernameInput.placeholder = ADMIN_UI_TEXT.USERS_USERNAME_PLACEHOLDER;
    usernameInput.minLength = ADMIN_USERS_LIMITS.MIN_USERNAME_LENGTH;
    usernameInput.maxLength = ADMIN_USERS_LIMITS.MAX_USERNAME_LENGTH;
    usernameInput.required = true;
    usernameInput.setAttribute("data-user-create-username", "true");
    this.createUsernameInput = usernameInput;

    const passwordInput = document.createElement("input");
    passwordInput.type = "password";
    passwordInput.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    passwordInput.placeholder = ADMIN_UI_TEXT.USERS_PASSWORD_PLACEHOLDER;
    passwordInput.minLength = ADMIN_USERS_LIMITS.MIN_PASSWORD_LENGTH;
    passwordInput.maxLength = ADMIN_USERS_LIMITS.MAX_PASSWORD_LENGTH;
    passwordInput.required = true;
    passwordInput.setAttribute("data-user-create-password", "true");
    this.createPasswordInput = passwordInput;

    const permsWrapper = document.createElement("div");
    permsWrapper.className = `${ADMIN_UI_CLASSES.USERS_PERMS_GROUP} ${ADMIN_UI_CLASSES.MEDIA_FORM_FULL}`;

    const permsTitle = document.createElement("span");
    permsTitle.className = ADMIN_UI_CLASSES.MEDIA_FIELD_HINT;
    permsTitle.textContent = ADMIN_UI_TEXT.USERS_PERMS_LABEL;
    permsWrapper.appendChild(permsTitle);

    const defaults = new Set(ROLE_DEFAULT_PERMISSIONS.librarian);
    this.createPermCheckboxes.clear();
    for (const perm of ADMIN_PERMISSIONS) {
      const label = document.createElement("label");
      label.className = ADMIN_UI_CLASSES.USERS_PERM_CHECK_LABEL;

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = ADMIN_UI_CLASSES.SURVEY_CHECKBOX;
      checkbox.value = perm;
      checkbox.checked = defaults.has(perm);
      checkbox.setAttribute("data-user-create-perm", perm);
      this.createPermCheckboxes.set(perm, checkbox);

      const textSpan = document.createElement("span");
      textSpan.textContent = PERMISSION_LABELS[perm];

      label.append(checkbox, textSpan);
      permsWrapper.appendChild(label);
    }

    const createFormError = createInlineErrorBanner();
    this.setCreateFormError = createFormError.setError;

    const clearCreateError = () => this.setCreateFormError?.(null);
    usernameInput.addEventListener("input", clearCreateError);
    passwordInput.addEventListener("input", clearCreateError);
    for (const checkbox of this.createPermCheckboxes.values()) {
      checkbox.addEventListener("change", clearCreateError);
    }

    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = `${ADMIN_UI_CLASSES.BUTTON_SUBMIT} ${ADMIN_UI_CLASSES.MEDIA_FORM_FULL}`;
    submitBtn.textContent = ADMIN_UI_TEXT.USERS_CREATE_BTN;
    submitBtn.setAttribute("data-user-create-submit", "true");
    this.createSubmitBtn = submitBtn;

    const credentialsGroup = createFormSectionGroup({
      key: "credentials",
      legendText: ADMIN_UI_TEXT.USERS_CREATE_GROUP_CREDENTIALS,
      children: [
        createLabeledField({
          id: "cv-user-create-username",
          labelText: ADMIN_UI_TEXT.USERS_USERNAME_LABEL,
          control: usernameInput,
          hintText: ADMIN_UI_TEXT.USERS_USERNAME_HINT,
          fullWidth: true,
        }),
        createLabeledField({
          id: "cv-user-create-password",
          labelText: ADMIN_UI_TEXT.USERS_PASSWORD_LABEL,
          control: passwordInput,
          hintText: ADMIN_UI_TEXT.USERS_PASSWORD_HINT,
          fullWidth: true,
        }),
      ],
    });

    const permissionsGroup = createFormSectionGroup({
      key: "permissions",
      legendText: ADMIN_UI_TEXT.USERS_CREATE_GROUP_PERMISSIONS,
      children: [permsWrapper],
    });

    form.append(
      credentialsGroup,
      permissionsGroup,
      createFormError.element,
      submitBtn,
    );
    form.addEventListener("reset", clearCreateError);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void this.handleCreateUserSubmit();
    });

    this.createFormEl = form;
    return form;
  }

  private async handleCreateUserSubmit(): Promise<void> {
    const username = this.createUsernameInput?.value.trim() ?? "";
    const password = this.createPasswordInput?.value ?? "";

    const selectedPerms = normalizePermissionsList(
      Array.from(this.createPermCheckboxes.entries())
        .filter(([, input]) => input.checked)
        .map(([perm]) => perm),
    );

    if (
      username.length < ADMIN_USERS_LIMITS.MIN_USERNAME_LENGTH ||
      /\s/.test(username)
    ) {
      this.setCreateFormError?.(ADMIN_UI_TEXT.USERS_MISSING_USERNAME_ERROR);
      return;
    }

    if (password.length < ADMIN_USERS_LIMITS.MIN_PASSWORD_LENGTH) {
      this.setCreateFormError?.(ADMIN_UI_TEXT.USERS_SHORT_PASSWORD_ERROR);
      return;
    }

    if (selectedPerms.length === 0) {
      this.setCreateFormError?.(ADMIN_UI_TEXT.USERS_NO_PERMISSIONS_ERROR);
      return;
    }

    this.setCreateFormError?.(null);
    const ok = await this.store.createUser({
      username,
      password,
      permissions: selectedPerms,
    });
    if (ok && this.createFormEl) {
      this.createFormEl.reset();
      const defaults = new Set(ROLE_DEFAULT_PERMISSIONS.librarian);
      for (const [perm, checkbox] of this.createPermCheckboxes.entries()) {
        checkbox.checked = defaults.has(perm);
      }
      void this.store.fetchAuditLogs();
    }
  }

  private buildAuditCard(): HTMLElement {
    const section = document.createElement("section");
    section.className = ADMIN_UI_CLASSES.AUDIT_SECTION;
    section.setAttribute("data-audit-logs-section", "true");

    const header = document.createElement("div");
    header.className = ADMIN_UI_CLASSES.CARD_HEADER;

    const titleGroup = document.createElement("div");
    titleGroup.className = ADMIN_UI_CLASSES.CARD_TITLE_GROUP;

    const title = document.createElement("h2");
    title.className = ADMIN_UI_CLASSES.CARD_TITLE;
    title.textContent = ADMIN_UI_TEXT.AUDIT_SECTION_TITLE;

    const subtitle = document.createElement("p");
    subtitle.className = ADMIN_UI_CLASSES.AUDIT_SUBTITLE;
    subtitle.textContent = ADMIN_UI_TEXT.AUDIT_SECTION_SUBTITLE;

    titleGroup.append(title, subtitle);
    header.appendChild(titleGroup);

    const filtersBar = document.createElement("div");
    filtersBar.className = ADMIN_UI_CLASSES.AUDIT_FILTERS;

    const actorInput = document.createElement("input");
    actorInput.type = "text";
    actorInput.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    actorInput.placeholder = ADMIN_UI_TEXT.AUDIT_FILTER_ACTOR_PLACEHOLDER;
    actorInput.setAttribute("data-audit-filter-actor", "true");
    actorInput.addEventListener("change", () => {
      void this.store.setAuditFilters({ actor: actorInput.value.trim() });
    });
    this.auditActorInput = actorInput;

    const actionSelect = document.createElement("select");
    actionSelect.className = ADMIN_UI_CLASSES.SURVEY_SELECT;
    actionSelect.setAttribute("data-audit-filter-action", "true");

    const allOption = document.createElement("option");
    allOption.value = "";
    allOption.textContent = ADMIN_UI_TEXT.AUDIT_FILTER_ACTION_ALL;
    actionSelect.appendChild(allOption);

    for (const [actionKey, actionLabel] of Object.entries(
      ADMIN_UI_TEXT.AUDIT_ACTION_LABELS,
    )) {
      const opt = document.createElement("option");
      opt.value = actionKey;
      opt.textContent = actionLabel;
      actionSelect.appendChild(opt);
    }

    actionSelect.addEventListener("change", () => {
      void this.store.setAuditFilters({ action: actionSelect.value });
    });
    this.auditActionSelect = actionSelect;

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = ADMIN_UI_CLASSES.AUDIT_CLEAR_BTN;
    clearBtn.textContent = ADMIN_UI_TEXT.AUDIT_FILTER_CLEAR_BTN;
    clearBtn.setAttribute("data-audit-filter-clear", "true");
    clearBtn.hidden = true;
    clearBtn.addEventListener("click", () => {
      void this.store.setAuditFilters({ actor: "", action: "" });
    });
    this.auditClearBtn = clearBtn;

    filtersBar.append(
      createLabeledField({
        id: "cv-audit-filter-actor",
        labelText: ADMIN_UI_TEXT.AUDIT_FILTER_ACTOR_LABEL,
        control: actorInput,
      }),
      createLabeledField({
        id: "cv-audit-filter-action",
        labelText: ADMIN_UI_TEXT.AUDIT_FILTER_ACTION_LABEL,
        control: actionSelect,
      }),
      clearBtn,
    );

    const tableWrapper = document.createElement("div");
    tableWrapper.className = ADMIN_UI_CLASSES.AUDIT_TABLE_WRAPPER;

    const table = document.createElement("table");
    table.className = ADMIN_UI_CLASSES.AUDIT_TABLE;

    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    const colTitles = [
      ADMIN_UI_TEXT.AUDIT_COL_TIME,
      ADMIN_UI_TEXT.AUDIT_COL_ACTOR,
      ADMIN_UI_TEXT.AUDIT_COL_ACTION,
      ADMIN_UI_TEXT.AUDIT_COL_TARGET,
      ADMIN_UI_TEXT.AUDIT_COL_DETAILS,
    ];
    for (const label of colTitles) {
      const th = document.createElement("th");
      th.className = ADMIN_UI_CLASSES.TABLE_TH;
      th.textContent = label;
      headRow.appendChild(th);
    }
    thead.appendChild(headRow);

    const tbody = document.createElement("tbody");
    this.auditTbodyEl = tbody;

    table.append(thead, tbody);
    tableWrapper.appendChild(table);

    const pagination = createListPaginationBar({
      attrName: "data-audit-pagination",
      ariaLabel: ADMIN_UI_TEXT.AUDIT_PAGINATION_ARIA,
      onPrev: () => {
        void this.store.setAuditPage(
          this.store.getState().auditPagination.page - 1,
        );
      },
      onNext: () => {
        void this.store.setAuditPage(
          this.store.getState().auditPagination.page + 1,
        );
      },
    });
    this.syncAuditPagination = pagination.sync;

    section.append(header, filtersBar, tableWrapper, pagination.bar);
    return section;
  }

  private render(state: AdminUsersState): void {
    this.renderBanners(state);

    if (this.createSubmitBtn) {
      this.createSubmitBtn.disabled = state.submitting;
      this.createSubmitBtn.textContent = state.submitting
        ? ADMIN_UI_TEXT.USERS_CREATING_BTN
        : ADMIN_UI_TEXT.USERS_CREATE_BTN;
    }

    const countUnit =
      state.users.length === 1
        ? ADMIN_UI_TEXT.USERS_COUNT_SINGULAR
        : ADMIN_UI_TEXT.USERS_COUNT_PLURAL;
    this.setListContext?.(
      ADMIN_UI_TEXT.USERS_LIST_HEADING,
      `${state.users.length}${countUnit}`,
    );

    this.renderUsersList(state);
    this.renderAuditTable(state);
  }

  private renderBanners(state: AdminUsersState): void {
    this.syncBanners?.(state.error, state.successMessage);
  }

  private renderUsersList(state: AdminUsersState): void {
    if (!this.usersListEl) {
      return;
    }

    this.runCardCleanups();
    while (this.usersListEl.firstChild) {
      this.usersListEl.firstChild.remove();
    }

    if (state.loadingUsers && state.users.length === 0) {
      this.usersListEl.appendChild(
        createListLoadingSkeleton("media", ADMIN_UI_TEXT.USERS_LOADING),
      );
      return;
    }

    if (state.users.length === 0) {
      const empty = document.createElement("p");
      empty.className = ADMIN_UI_CLASSES.CARD_SUBTITLE;
      empty.textContent = ADMIN_UI_TEXT.USERS_EMPTY;
      this.usersListEl.appendChild(empty);
      return;
    }

    const currentUserId = this.getCurrentUserId();
    for (const user of state.users) {
      this.usersListEl.appendChild(
        this.buildUserRowCard(user, currentUserId, state.submitting),
      );
    }
  }

  private buildUserRowCard(
    user: AdminAccountRecord,
    currentUserId: number | null,
    submitting: boolean,
  ): HTMLElement {
    const isSelf = currentUserId !== null && user.id === currentUserId;
    const isConfirmingStatus =
      this.activeCardMode.kind === "confirm-status" &&
      this.activeCardMode.userId === user.id;
    const isEditingPerms =
      this.activeCardMode.kind === "edit-perms" &&
      this.activeCardMode.userId === user.id;
    const isResettingPass =
      this.activeCardMode.kind === "reset-password" &&
      this.activeCardMode.userId === user.id;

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
            this.activeCardMode = { kind: "idle" };
            void this.store
              .updateUser({ id: user.id, isActive: !user.isActive })
              .then((ok) => {
                if (ok) {
                  void this.store.fetchAuditLogs();
                }
              });
          },
          onCancel: () => {
            this.activeCardMode = { kind: "idle" };
            this.renderUsersList(this.store.getState());
          },
        }),
      );
    } else {
      actionsCol.appendChild(
        createOverflowMenu({
          itemId: String(user.id),
          actionAttr: "data-user-action",
          idAttr: "data-user-id",
          onCleanup: (cleanup) => {
            this.cardCleanupFns.push(cleanup);
          },
          items: [
            {
              label: ADMIN_UI_TEXT.USERS_EDIT_PERMS_MENU_BTN,
              icon: "edit",
              action: "open-edit-perms",
              onClick: () => {
                this.activeCardMode = { kind: "edit-perms", userId: user.id };
                this.renderUsersList(this.store.getState());
              },
            },
            {
              label: ADMIN_UI_TEXT.USERS_RESET_PASS_MENU_BTN,
              icon: "key",
              action: "open-reset-password",
              onClick: () => {
                this.activeCardMode = {
                  kind: "reset-password",
                  userId: user.id,
                };
                this.renderUsersList(this.store.getState());
              },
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
              onClick: () => {
                this.activeCardMode = {
                  kind: "confirm-status",
                  userId: user.id,
                };
                this.renderUsersList(this.store.getState());
              },
            },
          ],
        }),
      );
    }

    mainRow.append(identity, actionsCol);
    card.appendChild(mainRow);

    if (isEditingPerms) {
      card.appendChild(this.buildEditPermsPanel(user, isSelf, submitting));
    } else if (isResettingPass) {
      card.appendChild(this.buildResetPasswordPanel(user, submitting));
    }

    return card;
  }

  private buildEditPermsPanel(
    user: AdminAccountRecord,
    isSelf: boolean,
    submitting: boolean,
  ): HTMLElement {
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
      void this.store
        .updateUser({ id: user.id, permissions: nextPerms })
        .then((ok) => {
          if (ok) {
            this.activeCardMode = { kind: "idle" };
            this.renderUsersList(this.store.getState());
            void this.store.fetchAuditLogs();
          }
        });
    });

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = ADMIN_UI_CLASSES.BUTTON_INLINE;
    cancelBtn.textContent = ADMIN_UI_TEXT.MEDIA_CANCEL_BTN;
    cancelBtn.setAttribute("data-user-action", "cancel-inline");
    cancelBtn.addEventListener("click", () => {
      this.activeCardMode = { kind: "idle" };
      this.renderUsersList(this.store.getState());
    });

    actions.append(saveBtn, cancelBtn);
    panel.append(permsGroup, panelError.element, actions);
    return panel;
  }

  private buildResetPasswordPanel(
    user: AdminAccountRecord,
    submitting: boolean,
  ): HTMLElement {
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
      void this.store
        .updateUser({ id: user.id, password: newPassword })
        .then((ok) => {
          if (ok) {
            this.activeCardMode = { kind: "idle" };
            this.renderUsersList(this.store.getState());
            void this.store.fetchAuditLogs();
          }
        });
    });

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = ADMIN_UI_CLASSES.BUTTON_INLINE;
    cancelBtn.textContent = ADMIN_UI_TEXT.MEDIA_CANCEL_BTN;
    cancelBtn.setAttribute("data-user-action", "cancel-inline");
    cancelBtn.addEventListener("click", () => {
      this.activeCardMode = { kind: "idle" };
      this.renderUsersList(this.store.getState());
    });

    actions.append(saveBtn, cancelBtn);
    panel.append(field, panelError.element, actions);
    return panel;
  }

  private renderAuditTable(state: AdminUsersState): void {
    if (this.auditActorInput) {
      this.auditActorInput.value = state.auditFilters.actor;
    }
    if (this.auditActionSelect) {
      this.auditActionSelect.value = state.auditFilters.action;
    }
    if (this.auditClearBtn) {
      const hasActiveFilter =
        state.auditFilters.actor.trim().length > 0 ||
        state.auditFilters.action.trim().length > 0;
      this.auditClearBtn.hidden = !hasActiveFilter;
    }

    if (this.auditTbodyEl) {
      while (this.auditTbodyEl.firstChild) {
        this.auditTbodyEl.firstChild.remove();
      }

      if (state.auditLogs.length === 0) {
        const emptyRow = document.createElement("tr");
        const emptyCell = document.createElement("td");
        emptyCell.className = ADMIN_UI_CLASSES.TABLE_TD;
        emptyCell.setAttribute("colspan", "5");
        emptyCell.textContent = state.loadingAuditLogs
          ? ADMIN_UI_TEXT.AUDIT_LOADING
          : ADMIN_UI_TEXT.AUDIT_EMPTY;
        emptyRow.appendChild(emptyCell);
        this.auditTbodyEl.appendChild(emptyRow);
      } else {
        for (const entry of state.auditLogs) {
          this.auditTbodyEl.appendChild(this.buildAuditRow(entry));
        }
      }
    }

    this.syncAuditPagination?.(
      state.auditPagination.page,
      state.auditPagination.totalPages,
    );
  }

  private buildAuditRow(entry: AdminAuditLogRecord): HTMLTableRowElement {
    const row = document.createElement("tr");

    const timeCell = document.createElement("td");
    timeCell.className = `${ADMIN_UI_CLASSES.TABLE_TD} ${ADMIN_UI_CLASSES.TABLE_TD_TIME}`;
    timeCell.textContent = formatMuseumTimestamp(entry.createdAt);

    const actorCell = document.createElement("td");
    actorCell.className = ADMIN_UI_CLASSES.TABLE_TD;
    actorCell.textContent = entry.actorUsername;

    const actionCell = document.createElement("td");
    actionCell.className = ADMIN_UI_CLASSES.TABLE_TD;
    const actionLabels = ADMIN_UI_TEXT.AUDIT_ACTION_LABELS as Record<
      string,
      string
    >;
    const actionChip = document.createElement("span");
    const chipModifier = DANGER_AUDIT_ACTIONS.has(entry.action)
      ? ADMIN_UI_CLASSES.AUDIT_ACTION_CHIP_DANGER
      : SUCCESS_AUDIT_ACTIONS.has(entry.action)
        ? ADMIN_UI_CLASSES.AUDIT_ACTION_CHIP_SUCCESS
        : ADMIN_UI_CLASSES.AUDIT_ACTION_CHIP_INFO;
    actionChip.className = `${ADMIN_UI_CLASSES.AUDIT_ACTION_CHIP} ${chipModifier}`;
    actionChip.textContent = actionLabels[entry.action] ?? entry.action;
    actionCell.appendChild(actionChip);

    const targetCell = document.createElement("td");
    targetCell.className = ADMIN_UI_CLASSES.TABLE_TD;
    targetCell.textContent = formatAuditTarget(entry);

    const detailsCell = document.createElement("td");
    detailsCell.className = `${ADMIN_UI_CLASSES.TABLE_TD} ${ADMIN_UI_CLASSES.TABLE_TD_FEEDBACK}`;
    detailsCell.textContent = formatAuditDetails(entry);

    row.append(timeCell, actorCell, actionCell, targetCell, detailsCell);
    return row;
  }
}

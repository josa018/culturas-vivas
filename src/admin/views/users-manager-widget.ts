import {
  ADMIN_PERMISSIONS,
  ROLE_DEFAULT_PERMISSIONS,
  normalizePermissionsList,
  type AdminPermission,
} from "../../shared/admin-permissions";
import {
  ADMIN_USERS_LIMITS,
  ADMIN_UI_CLASSES,
  ADMIN_UI_TEXT,
} from "../constants";
import {
  AdminUsersStore,
  type AdminUsersState,
} from "../users-store";
import {
  createFormSectionGroup,
  createInlineErrorBanner,
  createLabeledField,
  createListContextHeader,
  createListLoadingSkeleton,
  createStatusBanners,
} from "./admin-form-helpers";
import { AuditLogsPanel, PERMISSION_LABELS } from "./audit-logs-panel";
import {
  createUserAccountCard,
  type UserCardMode,
} from "./user-account-card";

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
  private auditLogsPanel: AuditLogsPanel | null = null;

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
    const auditLogsPanel = new AuditLogsPanel({
      onSetFilters: (patch) => {
        void this.store.setAuditFilters(patch);
      },
      onChangePage: (delta) => {
        void this.store.setAuditPage(
          this.store.getState().auditPagination.page + delta,
        );
      },
    });
    this.auditLogsPanel = auditLogsPanel;
    wrapper.append(accountsCard, auditLogsPanel.element);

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
    this.auditLogsPanel = null;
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
    this.auditLogsPanel?.render(state);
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
        createUserAccountCard({
          user,
          isSelf: currentUserId !== null && user.id === currentUserId,
          submitting: state.submitting,
          activeCardMode: this.activeCardMode,
          onSetMode: (mode) => {
            this.activeCardMode = mode;
            this.renderUsersList(this.store.getState());
          },
          onUpdateUser: (input) => this.store.updateUser(input),
          onActionSucceeded: () => {
            void this.store.fetchAuditLogs();
          },
          onCleanup: (cleanup) => {
            this.cardCleanupFns.push(cleanup);
          },
        }),
      );
    }
  }
}

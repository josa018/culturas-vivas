import type {
  AdminPermission,
  AdminUserRole,
} from "../shared/admin-permissions";
import { mapAdminErrorMessage } from "./admin-error-mapper";
import { AdminFeedbackTimer } from "./admin-feedback-timer";
import {
  AdminHttpError,
  createDefaultAdminFetcher,
  type AdminNetworkFetcher,
} from "./admin-http-client";
import {
  ADMIN_MEDIA_LIMITS,
  ADMIN_USERS_ENDPOINTS,
  ADMIN_USERS_LIMITS,
  ADMIN_UI_TEXT,
} from "./constants";

const HTTP_STATUS_UNAUTHORIZED = 401;

export interface AdminAccountRecord {
  readonly id: number;
  readonly username: string;
  readonly role: AdminUserRole;
  readonly isActive: boolean;
  readonly permissions: AdminPermission[];
  readonly createdAt: string;
  readonly lastLoginAt: string | null;
  readonly updatedAt: string;
}

export interface AdminAuditLogRecord {
  readonly id: number;
  readonly actorUserId: number | null;
  readonly actorUsername: string;
  readonly action: string;
  readonly targetType: string | null;
  readonly targetId: string | null;
  readonly details: Record<string, unknown> | null;
  readonly createdAt: string;
}

export interface AuditLogFilters {
  readonly actor: string;
  readonly action: string;
}

export interface AuditLogPagination {
  readonly page: number;
  readonly pageSize: number;
  readonly totalItems: number;
  readonly totalPages: number;
}

export interface AdminUsersState {
  readonly users: readonly AdminAccountRecord[];
  readonly auditLogs: readonly AdminAuditLogRecord[];
  readonly auditFilters: AuditLogFilters;
  readonly auditPagination: AuditLogPagination;
  readonly loadingUsers: boolean;
  readonly loadingAuditLogs: boolean;
  readonly submitting: boolean;
  readonly error: string | null;
  readonly successMessage: string | null;
}

export interface CreateAdminUserInput {
  readonly username: string;
  readonly password: string;
  readonly role?: AdminUserRole;
  readonly permissions: readonly AdminPermission[];
}

export interface UpdateAdminUserInput {
  readonly id: number;
  readonly role?: AdminUserRole;
  readonly permissions?: readonly AdminPermission[];
  readonly isActive?: boolean;
  readonly password?: string;
}

export interface AdminUsersStoreOptions {
  readonly getToken: () => string | null;
  readonly onUnauthorized?: () => void;
  readonly fetcher?: AdminNetworkFetcher;
}

export type AdminUsersListener = (state: AdminUsersState) => void;

/**
 * Manages staff accounts, granular permissions, and paginated action audit logs for `/admin`.
 */
export class AdminUsersStore {
  private readonly getToken: () => string | null;
  private readonly onUnauthorized?: () => void;
  private readonly fetcher: AdminNetworkFetcher;
  private readonly listeners = new Set<AdminUsersListener>();
  private readonly successTimer: AdminFeedbackTimer;
  private state: AdminUsersState = {
    users: [],
    auditLogs: [],
    auditFilters: { actor: "", action: "" },
    auditPagination: {
      page: 1,
      pageSize: ADMIN_USERS_LIMITS.AUDIT_PAGE_SIZE,
      totalItems: 0,
      totalPages: 1,
    },
    loadingUsers: false,
    loadingAuditLogs: false,
    submitting: false,
    error: null,
    successMessage: null,
  };

  constructor(options: AdminUsersStoreOptions) {
    this.getToken = options.getToken;
    this.onUnauthorized = options.onUnauthorized;
    this.fetcher = options.fetcher ?? createDefaultAdminFetcher();
    this.successTimer = new AdminFeedbackTimer(
      ADMIN_MEDIA_LIMITS.SUCCESS_AUTO_DISMISS_MS,
      () => {
        if (!this.state.successMessage) {
          return;
        }
        this.state = { ...this.state, successMessage: null };
        this.notify();
      },
    );
  }

  public getState(): AdminUsersState {
    return this.state;
  }

  public subscribe(listener: AdminUsersListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public clearFeedback(): void {
    this.successTimer.clear();
    if (!this.state.error && !this.state.successMessage) {
      return;
    }
    this.state = { ...this.state, error: null, successMessage: null };
    this.notify();
  }

  public async fetchUsers(): Promise<void> {
    const headers = this.requireAuthHeaders();
    if (!headers) {
      return;
    }
    this.state = { ...this.state, loadingUsers: true, error: null };
    this.notify();

    try {
      const response = await this.fetcher.get<{
        readonly users?: readonly AdminAccountRecord[];
      }>(ADMIN_USERS_ENDPOINTS.USERS, headers);
      const users = Array.isArray(response?.users) ? response.users : [];
      this.state = {
        ...this.state,
        users: [...users],
        loadingUsers: false,
      };
      this.notify();
    } catch (error) {
      this.state = {
        ...this.state,
        loadingUsers: false,
        error: this.handleRequestError(error, ADMIN_UI_TEXT.USERS_EMPTY),
      };
      this.notify();
    }
  }

  public async createUser(input: CreateAdminUserInput): Promise<boolean> {
    const headers = this.requireAuthHeaders();
    if (!headers) {
      return false;
    }
    this.successTimer.clear();
    this.state = {
      ...this.state,
      submitting: true,
      error: null,
      successMessage: null,
    };
    this.notify();

    try {
      const response = await this.fetcher.post<{
        readonly user?: AdminAccountRecord;
      }>(ADMIN_USERS_ENDPOINTS.USERS, input, headers);
      const created = response?.user;
      this.state = {
        ...this.state,
        users: created ? [...this.state.users, created] : this.state.users,
        submitting: false,
        successMessage: ADMIN_UI_TEXT.USERS_SUCCESS_CREATE,
      };
      this.successTimer.schedule();
      this.notify();
      return true;
    } catch (error) {
      this.state = {
        ...this.state,
        submitting: false,
        error: this.handleRequestError(error, ADMIN_UI_TEXT.USERS_EMPTY),
      };
      this.notify();
      return false;
    }
  }

  public async updateUser(input: UpdateAdminUserInput): Promise<boolean> {
    const headers = this.requireAuthHeaders();
    if (!headers || !this.fetcher.patch) {
      return false;
    }
    this.successTimer.clear();
    this.state = {
      ...this.state,
      submitting: true,
      error: null,
      successMessage: null,
    };
    this.notify();

    try {
      const response = await this.fetcher.patch<{
        readonly user?: AdminAccountRecord;
      }>(ADMIN_USERS_ENDPOINTS.USERS, input, headers);
      const updated = response?.user;
      this.state = {
        ...this.state,
        users: updated
          ? this.state.users.map((u) => (u.id === updated.id ? updated : u))
          : this.state.users,
        submitting: false,
        successMessage: ADMIN_UI_TEXT.USERS_SUCCESS_UPDATE,
      };
      this.successTimer.schedule();
      this.notify();
      return true;
    } catch (error) {
      this.state = {
        ...this.state,
        submitting: false,
        error: this.handleRequestError(error, ADMIN_UI_TEXT.USERS_EMPTY),
      };
      this.notify();
      return false;
    }
  }

  public async setAuditFilters(
    partial: Partial<AuditLogFilters>,
  ): Promise<void> {
    this.state = {
      ...this.state,
      auditFilters: {
        ...this.state.auditFilters,
        ...partial,
      },
      auditPagination: {
        ...this.state.auditPagination,
        page: 1,
      },
    };
    this.notify();
    await this.fetchAuditLogs();
  }

  public async setAuditPage(page: number): Promise<void> {
    const clamped = Math.min(
      Math.max(1, this.state.auditPagination.totalPages),
      Math.max(1, Math.floor(page)),
    );
    if (clamped === this.state.auditPagination.page) {
      return;
    }
    this.state = {
      ...this.state,
      auditPagination: {
        ...this.state.auditPagination,
        page: clamped,
      },
    };
    this.notify();
    await this.fetchAuditLogs();
  }

  public async fetchAuditLogs(): Promise<void> {
    const headers = this.requireAuthHeaders();
    if (!headers) {
      return;
    }
    this.state = { ...this.state, loadingAuditLogs: true };
    this.notify();

    try {
      const url = this.buildAuditLogsUrl();
      const response = await this.fetcher.get<{
        readonly logs?: readonly AdminAuditLogRecord[];
        readonly pagination?: Partial<AuditLogPagination>;
      }>(url, headers);
      const logs = Array.isArray(response?.logs) ? response.logs : [];
      const totalItems = Number(response?.pagination?.totalItems ?? logs.length);
      const pageSize = Number(
        response?.pagination?.pageSize ?? ADMIN_USERS_LIMITS.AUDIT_PAGE_SIZE,
      );
      const totalPages = Math.max(
        1,
        Number(
          response?.pagination?.totalPages ?? Math.ceil(totalItems / pageSize),
        ),
      );
      const page = Math.min(
        totalPages,
        Math.max(1, Number(response?.pagination?.page ?? 1)),
      );
      this.state = {
        ...this.state,
        auditLogs: [...logs],
        auditPagination: {
          page,
          pageSize,
          totalItems,
          totalPages,
        },
        loadingAuditLogs: false,
      };
      this.notify();
    } catch (error) {
      this.state = {
        ...this.state,
        loadingAuditLogs: false,
        error: this.handleRequestError(error, ADMIN_UI_TEXT.AUDIT_EMPTY),
      };
      this.notify();
    }
  }

  private buildAuditLogsUrl(): string {
    const params = new URLSearchParams();
    const actor = this.state.auditFilters.actor.trim();
    const action = this.state.auditFilters.action.trim();
    if (actor) {
      params.set("actor", actor);
    }
    if (action) {
      params.set("action", action);
    }
    params.set("page", String(this.state.auditPagination.page));
    params.set("pageSize", String(this.state.auditPagination.pageSize));
    const separator = ADMIN_USERS_ENDPOINTS.AUDIT_LOGS.includes("?")
      ? "&"
      : "?";
    return `${ADMIN_USERS_ENDPOINTS.AUDIT_LOGS}${separator}${params.toString()}`;
  }

  private requireAuthHeaders(): Record<string, string> | null {
    const token = this.getToken();
    if (!token) {
      this.onUnauthorized?.();
      return null;
    }
    return { Authorization: `Bearer ${token}` };
  }

  private handleRequestError(error: unknown, fallbackMessage: string): string {
    if (
      error instanceof AdminHttpError &&
      error.status === HTTP_STATUS_UNAUTHORIZED
    ) {
      this.onUnauthorized?.();
    }
    return mapAdminErrorMessage(error, fallbackMessage);
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }
}

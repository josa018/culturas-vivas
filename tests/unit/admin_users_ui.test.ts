// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ADMIN_HTTP_ERROR_TEXT,
  ADMIN_UI_CLASSES,
  ADMIN_UI_TEXT,
  AdminAuthStore,
  AdminDashboardStore,
  AdminDashboardView,
  AdminHttpError,
  AdminUsersStore,
  UsersManagerWidget,
  type AdminNetworkFetcher,
} from "../../src/admin";
import type { StorageAdapter } from "../../src/navigation/session-store";

class InMemoryStorage implements StorageAdapter {
  private readonly store = new Map<string, string>();
  public getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  public setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  public removeItem(key: string): void {
    this.store.delete(key);
  }
  public clear(): void {
    this.store.clear();
  }
}

describe("Task 4.1: Client Permissions, AdminUsersStore, & UsersManagerWidget", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("AdminAuthStore persists user.permissions and hasPermission checks granted entries", async () => {
    const storage = new InMemoryStorage();
    const fetcher: AdminNetworkFetcher = {
      get: vi.fn(async () => ({})),
      post: vi.fn(async () => ({
        token: "jwt-token",
        user: {
          id: 7,
          username: "moderador",
          role: "librarian",
          permissions: ["telemetry", "audio"],
        },
      })),
    };

    const authStore = new AdminAuthStore(storage, fetcher);
    const ok = await authStore.login({ username: "moderador", password: "pw" });
    expect(ok).toBe(true);
    expect(authStore.getState().user).toEqual({
      id: 7,
      username: "moderador",
      role: "librarian",
      permissions: ["telemetry", "audio"],
    });
    expect(authStore.hasPermission("telemetry")).toBe(true);
    expect(authStore.hasPermission("audio")).toBe(true);
    expect(authStore.hasPermission("media")).toBe(false);
    expect(authStore.hasPermission("users")).toBe(false);

    // Reloading from persisted storage preserves permissions
    const rehydrated = new AdminAuthStore(storage, fetcher);
    expect(rehydrated.getState().user?.permissions).toEqual([
      "telemetry",
      "audio",
    ]);
    expect(rehydrated.hasPermission("audio")).toBe(true);
  });

  it("AdminUsersStore maps 403 to ADMIN_HTTP_ERROR_TEXT.FORBIDDEN without clearing auth and creates/updates users + audit logs", async () => {
    let unauthorizedCalls = 0;
    const getCalls: string[] = [];
    const postCalls: Array<{ url: string; body: unknown }> = [];
    const patchCalls: Array<{ url: string; body: unknown }> = [];

    const fetcher: AdminNetworkFetcher = {
      get: vi.fn(async (url: string) => {
        getCalls.push(url);
        if (url.includes("audit-logs")) {
          return {
            logs: [
              {
                id: 9,
                actorUserId: 1,
                actorUsername: "director",
                action: "MEDIA_DELETE",
                targetType: "media_item",
                targetId: "42",
                details: {},
                createdAt: "2026-12-02 18:00:00",
              },
            ],
            pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
          };
        }
        return {
          users: [
            {
              id: 1,
              username: "director",
              role: "admin",
              isActive: true,
              permissions: ["telemetry", "media", "audio", "users"],
              createdAt: "2026-12-01",
              lastLoginAt: "2026-12-02",
              updatedAt: "2026-12-02",
            },
          ],
        };
      }),
      post: vi.fn(async (url: string, body?: unknown) => {
        postCalls.push({ url, body });
        return {
          user: {
            id: 2,
            username: "nuevo_curador",
            role: "librarian",
            isActive: true,
            permissions: ["media", "audio"],
            createdAt: "2026-12-02",
            lastLoginAt: null,
            updatedAt: "2026-12-02",
          },
        };
      }),
      patch: vi.fn(async (url: string, body?: unknown) => {
        patchCalls.push({ url, body });
        throw new AdminHttpError(403, "Forbidden");
      }),
    };

    const store = new AdminUsersStore({
      getToken: () => "jwt-token",
      onUnauthorized: () => {
        unauthorizedCalls += 1;
      },
      fetcher,
    });

    await store.fetchUsers();
    expect(store.getState().users).toHaveLength(1);

    await store.createUser({
      username: "nuevo_curador",
      password: "password_123",
      role: "librarian",
      permissions: ["media", "audio"],
    });
    expect(postCalls).toHaveLength(1);
    expect(store.getState().users).toHaveLength(2);

    const updatedOk = await store.updateUser({
      id: 2,
      permissions: ["telemetry"],
    });
    expect(updatedOk).toBe(false);
    expect(unauthorizedCalls).toBe(0);
    expect(store.getState().error).toBe(ADMIN_HTTP_ERROR_TEXT.FORBIDDEN);

    await store.setAuditFilters({ actor: "director", action: "MEDIA_DELETE" });
    expect(getCalls.some((u) => u.includes("actor=director") && u.includes("action=MEDIA_DELETE"))).toBe(true);
    expect(store.getState().auditLogs).toHaveLength(1);
  });

  it("AdminDashboardView renders only tabs matching user.permissions and fetches users/logs when [data-admin-tab=\"users\"] opens", async () => {
    const getCalls: string[] = [];
    const fetcher: AdminNetworkFetcher = {
      get: vi.fn(async (url: string) => {
        getCalls.push(url);
        if (url.includes("audit-logs")) {
          return {
            logs: [],
            pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 1 },
          };
        }
        if (url.includes("/api/admin/users")) {
          return { users: [] };
        }
        return {
          items: [],
          portalCovers: [],
          storageUsageBytes: 0,
          maxStorageBytes: 8_589_934_592,
        };
      }),
      post: vi.fn(async () => ({
        token: "jwt-users-media",
        user: {
          id: 3,
          username: "gestor_usuarios",
          role: "admin",
          permissions: ["media", "users"],
        },
      })),
    };

    const authStore = new AdminAuthStore(new InMemoryStorage(), fetcher);
    await authStore.login({ username: "gestor_usuarios", password: "pw" });

    const dashboardStore = new AdminDashboardStore({
      getToken: () => authStore.getState().token,
      fetcher,
    });
    const usersStore = new AdminUsersStore({
      getToken: () => authStore.getState().token,
      fetcher,
    });

    const parent = document.createElement("div");
    document.body.appendChild(parent);

    const view = new AdminDashboardView({
      authStore,
      dashboardStore,
      usersStore,
      onLogout: () => {},
    });
    view.mount(parent);

    expect(parent.querySelector('[data-admin-tab="telemetry"]')).toBeNull();
    expect(parent.querySelector('[data-admin-tab="playlists"]')).toBeNull();
    const mediaTab = parent.querySelector('[data-admin-tab="media"]') as HTMLButtonElement;
    const usersTab = parent.querySelector('[data-admin-tab="users"]') as HTMLButtonElement;
    expect(mediaTab).not.toBeNull();
    expect(usersTab).not.toBeNull();
    expect(view.getActiveTab()).toBe("media");

    usersTab.click();
    await vi.waitFor(() => {
      expect(getCalls.some((u) => u.includes("/api/admin/users"))).toBe(true);
      expect(getCalls.some((u) => u.includes("resource=audit-logs"))).toBe(true);
    });
    expect(view.getActiveTab()).toBe("users");

    view.unmount();
  });

  it("UsersManagerWidget submits user creation, edits permission checkboxes, resets passwords, toggles status, and filters audit logs", async () => {
    const postBodies: unknown[] = [];
    const patchBodies: unknown[] = [];
    const getCalls: string[] = [];

    const users = [
      {
        id: 1,
        username: "director",
        role: "admin",
        isActive: true,
        permissions: ["telemetry", "media", "audio", "users"],
        createdAt: "2026-12-01",
        lastLoginAt: "2026-12-02",
        updatedAt: "2026-12-02",
      },
      {
        id: 2,
        username: "curador_sierra",
        role: "librarian",
        isActive: true,
        permissions: ["telemetry", "media"],
        createdAt: "2026-12-01",
        lastLoginAt: null,
        updatedAt: "2026-12-01",
      },
    ];

    const fetcher: AdminNetworkFetcher = {
      get: vi.fn(async (url: string) => {
        getCalls.push(url);
        if (url.includes("audit-logs")) {
          return {
            logs: [
              {
                id: 10,
                actorUserId: 1,
                actorUsername: "director",
                action: "USER_CREATE",
                targetType: "admin_user",
                targetId: "2",
                details: { username: "curador_sierra" },
                createdAt: "2026-12-02 10:00:00",
              },
            ],
            pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
          };
        }
        return { users };
      }),
      post: vi.fn(async (_url: string, body?: unknown) => {
        postBodies.push(body);
        return {
          user: {
            id: 3,
            username: (body as { username: string }).username,
            role: (body as { role: string }).role,
            isActive: true,
            permissions: (body as { permissions: string[] }).permissions,
            createdAt: "2026-12-02",
            lastLoginAt: null,
            updatedAt: "2026-12-02",
          },
        };
      }),
      patch: vi.fn(async (_url: string, body?: unknown) => {
        patchBodies.push(body);
        const payload = body as {
          id: number;
          permissions?: string[];
          isActive?: boolean;
        };
        const target = users.find((u) => u.id === payload.id)!;
        return {
          user: {
            ...target,
            permissions: payload.permissions ?? target.permissions,
            isActive: payload.isActive ?? target.isActive,
          },
        };
      }),
    };

    const usersStore = new AdminUsersStore({
      getToken: () => "jwt-token",
      fetcher,
    });
    await usersStore.fetchUsers();
    await usersStore.fetchAuditLogs();

    const parent = document.createElement("div");
    document.body.appendChild(parent);

    const widget = new UsersManagerWidget(usersStore, () => 1);
    widget.mount(parent);

    // Split workspace + count header + no role dropdown/badges + overflow menu self-protection
    expect(parent.querySelector("[data-user-create-role]")).toBeNull();
    expect(parent.querySelector('[data-users-list-header]')?.textContent).toContain("2 cuentas");
    expect(parent.querySelector('[data-user-row="2"]')?.textContent).toContain(
      `${ADMIN_UI_TEXT.USER_PERM_TELEMETRY} · ${ADMIN_UI_TEXT.USER_PERM_MEDIA}`,
    );
    const selfToggleMenuBtn = parent.querySelector(
      '[data-user-row="1"] [data-user-action="toggle-status"]',
    ) as HTMLButtonElement;
    expect(selfToggleMenuBtn.disabled).toBe(true);

    // Permission checkboxes include users ("Gestionar usuarios y bitácora")
    const usersCheckbox = parent.querySelector(
      '[data-user-create-perm="users"]',
    ) as HTMLInputElement;
    expect(usersCheckbox).not.toBeNull();
    expect(parent.textContent).toContain(ADMIN_UI_TEXT.USER_PERM_USERS);

    // Create user form submission without role selector
    const usernameInput = parent.querySelector(
      "[data-user-create-username]",
    ) as HTMLInputElement;
    const passwordInput = parent.querySelector(
      "[data-user-create-password]",
    ) as HTMLInputElement;
    const createForm = parent.querySelector(
      "[data-user-create-form]",
    ) as HTMLFormElement;
    usernameInput.value = "moderador_opiniones";
    passwordInput.value = "clave_segura_99";
    usersCheckbox.checked = true;
    createForm.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));

    await vi.waitFor(() => expect(postBodies).toHaveLength(1));
    expect(postBodies[0]).toMatchObject({
      username: "moderador_opiniones",
      permissions: expect.arrayContaining(["users"]),
    });

    // Open overflow menu for user 2 -> Editar permisos -> save
    (
      parent.querySelector(
        '[data-user-row="2"] [data-user-action="more-actions"]',
      ) as HTMLButtonElement
    ).click();
    (
      parent.querySelector(
        '[data-user-row="2"] [data-user-action="open-edit-perms"]',
      ) as HTMLButtonElement
    ).click();

    const editAudioCheckbox = parent.querySelector(
      '[data-user-row="2"] [data-user-perm="audio"]',
    ) as HTMLInputElement;
    expect(editAudioCheckbox).not.toBeNull();
    editAudioCheckbox.checked = true;
    const savePermsBtn = parent.querySelector(
      '[data-user-row="2"] [data-user-action="save-perms"]',
    ) as HTMLButtonElement;
    savePermsBtn.click();

    await vi.waitFor(() => expect(patchBodies.length).toBeGreaterThanOrEqual(1));
    expect(patchBodies[0]).toMatchObject({
      id: 2,
      permissions: expect.arrayContaining(["telemetry", "media", "audio"]),
    });

    // Open overflow menu -> Restablecer contraseña -> save
    await vi.waitFor(() => {
      expect(
        parent.querySelector('[data-user-row="2"] [data-user-action="more-actions"]'),
      ).not.toBeNull();
    });
    (
      parent.querySelector(
        '[data-user-row="2"] [data-user-action="more-actions"]',
      ) as HTMLButtonElement
    ).click();
    (
      parent.querySelector(
        '[data-user-row="2"] [data-user-action="open-reset-password"]',
      ) as HTMLButtonElement
    ).click();

    const resetInput = parent.querySelector(
      '[data-user-row="2"] [data-user-reset-password]',
    ) as HTMLInputElement;
    const resetBtn = parent.querySelector(
      '[data-user-row="2"] [data-user-action="reset-password"]',
    ) as HTMLButtonElement;
    resetInput.value = "nueva_clave_1234";
    resetBtn.click();
    await vi.waitFor(() => expect(patchBodies.length).toBeGreaterThanOrEqual(2));
    expect(patchBodies[1]).toEqual({ id: 2, password: "nueva_clave_1234" });

    // Open overflow menu -> Desactivar -> two-step inline confirmation
    await vi.waitFor(() => {
      expect(
        parent.querySelector('[data-user-row="2"] [data-user-action="more-actions"]'),
      ).not.toBeNull();
    });
    (
      parent.querySelector(
        '[data-user-row="2"] [data-user-action="more-actions"]',
      ) as HTMLButtonElement
    ).click();
    (
      parent.querySelector(
        '[data-user-row="2"] [data-user-action="toggle-status"]',
      ) as HTMLButtonElement
    ).click();
    expect(patchBodies).toHaveLength(2);
    (
      parent.querySelector(
        '[data-user-row="2"] [data-user-action="confirm-delete"]',
      ) as HTMLButtonElement
    ).click();
    await vi.waitFor(() => expect(patchBodies.length).toBeGreaterThanOrEqual(3));
    expect(patchBodies[2]).toEqual({ id: 2, isActive: false });

    // Audit log filter interaction + clear filters button + human-readable timestamp & details
    const actionFilter = parent.querySelector(
      "[data-audit-filter-action]",
    ) as HTMLSelectElement;
    const clearBtn = parent.querySelector(
      "[data-audit-filter-clear]",
    ) as HTMLButtonElement;
    expect(clearBtn.hidden).toBe(true);

    actionFilter.value = "MEDIA_CREATE";
    actionFilter.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => {
      expect(getCalls.some((u) => u.includes("action=MEDIA_CREATE"))).toBe(true);
    });
    expect(clearBtn.hidden).toBe(false);
    expect(parent.querySelector("[data-audit-logs-section]")?.textContent).toContain("curador_sierra");

    clearBtn.click();
    await vi.waitFor(() => {
      expect(clearBtn.hidden).toBe(true);
    });

    widget.unmount();
  });

  it("UsersManagerWidget places validation errors inside form/card drawers and auto-dismisses success toast", async () => {
    vi.useFakeTimers();
    try {
      const fetcher: AdminNetworkFetcher = {
        get: vi.fn(async (url: string) => {
          if (url.includes("audit-logs")) {
            return {
              logs: [],
              pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 1 },
            };
          }
          return {
            users: [
              {
                id: 1,
                username: "director",
                role: "admin",
                isActive: true,
                permissions: ["telemetry", "media", "audio", "users"],
                createdAt: "2026-12-01",
                lastLoginAt: null,
                updatedAt: "2026-12-01",
              },
            ],
          };
        }),
        post: vi.fn(async (_url: string, body?: unknown) => ({
          user: {
            id: 2,
            username: (body as { username: string }).username,
            role: "librarian",
            isActive: true,
            permissions: (body as { permissions: string[] }).permissions,
            createdAt: "2026-12-02",
            lastLoginAt: null,
            updatedAt: "2026-12-02",
          },
        })),
      };

      const store = new AdminUsersStore({ getToken: () => "jwt", fetcher });
      await store.fetchUsers();

      const parent = document.createElement("div");
      document.body.appendChild(parent);
      const widget = new UsersManagerWidget(store, () => 1);
      widget.mount(parent);

      const createForm = parent.querySelector(
        "[data-user-create-form]",
      ) as HTMLFormElement;
      expect(createForm.noValidate).toBe(true);
      createForm.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
      const createErr = createForm.querySelector(
        '[data-inline-error="true"]',
      ) as HTMLElement;
      expect(createErr.textContent).toBe(
        ADMIN_UI_TEXT.USERS_MISSING_USERNAME_ERROR,
      );
      expect(store.getState().error).toBeNull();

      // Open password reset drawer -> short password validates inline inside drawer
      (
        parent.querySelector(
          '[data-user-row="1"] [data-user-action="more-actions"]',
        ) as HTMLButtonElement
      ).click();
      (
        parent.querySelector(
          '[data-user-row="1"] [data-user-action="open-reset-password"]',
        ) as HTMLButtonElement
      ).click();
      (
        parent.querySelector(
          '[data-user-row="1"] [data-user-action="reset-password"]',
        ) as HTMLButtonElement
      ).click();
      const drawerErr = parent.querySelector(
        '[data-user-reset-panel="1"] [data-inline-error="true"]',
      ) as HTMLElement;
      expect(drawerErr.textContent).toBe(
        ADMIN_UI_TEXT.USERS_SHORT_PASSWORD_ERROR,
      );

      // Successful create shows ONLY success toast (error toast stays hidden) and auto-dismisses after 4 seconds
      await store.createUser({
        username: "curador_ok",
        password: "password_1234",
        permissions: ["media"],
      });
      expect(store.getState().successMessage).toBe(
        ADMIN_UI_TEXT.USERS_SUCCESS_CREATE,
      );
      const errorToast = parent.querySelector(
        `[data-toast-region="true"] .${ADMIN_UI_CLASSES.TOAST_ERROR}`,
      ) as HTMLElement;
      const successToast = parent.querySelector(
        `[data-toast-region="true"] .${ADMIN_UI_CLASSES.TOAST_SUCCESS}`,
      ) as HTMLElement;
      expect(errorToast.hidden).toBe(true);
      expect(successToast.hidden).toBe(false);
      await vi.advanceTimersByTimeAsync(4500);
      expect(store.getState().successMessage).toBeNull();
      expect(successToast.hidden).toBe(true);

      widget.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it("ADMIN_UI_TEXT.USERS_SECTION_TITLE uses corrected Spanish grammar", () => {
    expect(ADMIN_UI_TEXT.USERS_SECTION_TITLE).toBe(
      "Usuarios del panel de administración",
    );
  });
});

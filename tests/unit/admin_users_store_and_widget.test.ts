import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminHttpError, type AdminNetworkFetcher } from "../../src/admin/admin-http-client";
import {
  ADMIN_HTTP_ERROR_TEXT,
  ADMIN_MEDIA_LIMITS,
  ADMIN_UI_TEXT,
} from "../../src/admin/constants";
import {
  AdminUsersStore,
  type AdminAccountRecord,
  type AdminAuditLogRecord,
} from "../../src/admin/users-store";
import { UsersManagerWidget } from "../../src/admin/views/users-manager-widget";

function makeAccount(overrides: Partial<AdminAccountRecord> = {}): AdminAccountRecord {
  return {
    id: 1,
    username: "director",
    role: "admin",
    isActive: true,
    permissions: ["telemetry", "media", "audio", "users"],
    createdAt: "2026-01-01 12:00:00",
    lastLoginAt: "2026-01-02 15:30:00",
    updatedAt: "2026-01-02 15:30:00",
    ...overrides,
  };
}

function makeAuditLog(overrides: Partial<AdminAuditLogRecord> = {}): AdminAuditLogRecord {
  return {
    id: 10,
    actorUserId: 1,
    actorUsername: "director",
    action: "USER_CREATE",
    targetType: "user",
    targetId: "2",
    details: { username: "curador", permissions: ["media"] },
    createdAt: "2026-01-02 16:00:00",
    ...overrides,
  };
}

function createMockFetcher(): {
  fetcher: AdminNetworkFetcher;
  getMock: ReturnType<typeof vi.fn>;
  postMock: ReturnType<typeof vi.fn>;
  patchMock: ReturnType<typeof vi.fn>;
} {
  const getMock = vi.fn();
  const postMock = vi.fn();
  const patchMock = vi.fn();
  return {
    getMock,
    postMock,
    patchMock,
    fetcher: {
      get: getMock as unknown as AdminNetworkFetcher["get"],
      post: postMock as unknown as AdminNetworkFetcher["post"],
      patch: patchMock as unknown as NonNullable<AdminNetworkFetcher["patch"]>,
    },
  };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe("AdminUsersStore", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("invokes onUnauthorized and skips network calls when token is missing", async () => {
    const { fetcher, getMock, postMock, patchMock } = createMockFetcher();
    const onUnauthorized = vi.fn();
    const store = new AdminUsersStore({
      getToken: () => null,
      onUnauthorized,
      fetcher,
    });

    await store.fetchUsers();
    const created = await store.createUser({
      username: "ana",
      password: "Password1234",
      permissions: ["media"],
    });
    const updated = await store.updateUser({ id: 2, isActive: false });
    await store.fetchAuditLogs();

    expect(created).toBe(false);
    expect(updated).toBe(false);
    expect(onUnauthorized).toHaveBeenCalledTimes(4);
    expect(getMock).not.toHaveBeenCalled();
    expect(postMock).not.toHaveBeenCalled();
    expect(patchMock).not.toHaveBeenCalled();
  });

  it("fetches, creates, and updates users with auto-dismissed success feedback and 401/409 handling", async () => {
    const { fetcher, getMock, postMock, patchMock } = createMockFetcher();
    const onUnauthorized = vi.fn();
    const director = makeAccount();
    const librarian = makeAccount({
      id: 2,
      username: "curador",
      role: "librarian",
      permissions: ["telemetry", "media"],
      lastLoginAt: null,
    });

    getMock.mockResolvedValueOnce({ users: [director] });
    postMock.mockResolvedValueOnce({ user: librarian });
    patchMock.mockResolvedValueOnce({
      user: { ...librarian, permissions: ["telemetry", "media", "audio"] },
    });

    const store = new AdminUsersStore({
      getToken: () => "jwt-token",
      onUnauthorized,
      fetcher,
    });

    await store.fetchUsers();
    expect(store.getState().users).toEqual([director]);
    expect(store.getState().loadingUsers).toBe(false);

    const createdOk = await store.createUser({
      username: "curador",
      password: "Password1234",
      permissions: ["telemetry", "media"],
    });
    expect(createdOk).toBe(true);
    expect(store.getState().users).toHaveLength(2);
    expect(store.getState().successMessage).toBe(ADMIN_UI_TEXT.USERS_SUCCESS_CREATE);

    vi.advanceTimersByTime(ADMIN_MEDIA_LIMITS.SUCCESS_AUTO_DISMISS_MS);
    expect(store.getState().successMessage).toBeNull();

    const updatedOk = await store.updateUser({
      id: 2,
      permissions: ["telemetry", "media", "audio"],
    });
    expect(updatedOk).toBe(true);
    expect(store.getState().users[1].permissions).toEqual(["telemetry", "media", "audio"]);

    // 409 conflict maps to user-friendly error without triggering onUnauthorized
    postMock.mockRejectedValueOnce(new AdminHttpError(409, "HTTP 409"));
    const conflictOk = await store.createUser({
      username: "curador",
      password: "Password1234",
      permissions: ["media"],
    });
    expect(conflictOk).toBe(false);
    expect(store.getState().error).toBe(ADMIN_HTTP_ERROR_TEXT.CONFLICT);
    expect(onUnauthorized).not.toHaveBeenCalled();

    // 401 unauthorized invokes onUnauthorized callback
    patchMock.mockRejectedValueOnce(new AdminHttpError(401, "HTTP 401"));
    const unauthOk = await store.updateUser({ id: 2, isActive: false });
    expect(unauthOk).toBe(false);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);

    store.clearFeedback();
    expect(store.getState().error).toBeNull();
    expect(store.getState().successMessage).toBeNull();
  });

  it("manages audit log filters, resets page on filter change, and clamps pagination bounds", async () => {
    const { fetcher, getMock } = createMockFetcher();
    getMock
      .mockResolvedValueOnce({
        logs: [makeAuditLog()],
        pagination: { page: 1, pageSize: 20, totalItems: 45, totalPages: 3 },
      })
      .mockResolvedValueOnce({
        logs: [makeAuditLog({ id: 11 })],
        pagination: { page: 2, pageSize: 20, totalItems: 45, totalPages: 3 },
      })
      .mockResolvedValueOnce({
        logs: [makeAuditLog({ id: 12 })],
        pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
      });

    const store = new AdminUsersStore({
      getToken: () => "jwt-token",
      fetcher,
    });

    await store.fetchAuditLogs();
    expect(store.getState().auditPagination).toEqual({
      page: 1,
      pageSize: 20,
      totalItems: 45,
      totalPages: 3,
    });

    // Requesting page 1 again is a no-op
    await store.setAuditPage(1);
    expect(getMock).toHaveBeenCalledTimes(1);

    await store.setAuditPage(2);
    expect(getMock).toHaveBeenLastCalledWith(
      expect.stringContaining("page=2"),
      expect.objectContaining({ Authorization: "Bearer jwt-token" }),
    );

    // Changing filters resets page back to 1 and includes actor/action query params
    await store.setAuditFilters({ actor: "director", action: "USER_CREATE" });
    const lastUrl = String(getMock.mock.calls.at(-1)?.[0] ?? "");
    expect(lastUrl).toContain("actor=director");
    expect(lastUrl).toContain("action=USER_CREATE");
    expect(lastUrl).toContain("page=1");
  });
});

describe("UsersManagerWidget", () => {
  let host: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    host = document.createElement("div");
    document.body.appendChild(host);
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("validates create form inputs, submits valid users, runs inline edit/reset/status actions, and cleans up document listeners on unmount", async () => {
    const director = makeAccount({ id: 1, username: "director" });
    const curator = makeAccount({
      id: 2,
      username: "curador",
      role: "librarian",
      permissions: ["telemetry", "media"],
      isActive: true,
    });
    const newStaff = makeAccount({
      id: 3,
      username: "guia_sala",
      role: "librarian",
      permissions: ["telemetry", "media"],
    });

    const { fetcher, getMock, postMock, patchMock } = createMockFetcher();
    getMock.mockImplementation(async (url: string) => {
      if (url.includes("audit-logs")) {
        return {
          logs: [makeAuditLog()],
          pagination: { page: 1, pageSize: 20, totalItems: 25, totalPages: 2 },
        };
      }
      return { users: [director, curator] };
    });
    postMock.mockResolvedValue({ user: newStaff });
    patchMock.mockImplementation(async (_url: string, body: Record<string, unknown>) => ({
      user: {
        ...curator,
        permissions: (body.permissions as AdminAccountRecord["permissions"]) ?? curator.permissions,
        isActive: typeof body.isActive === "boolean" ? body.isActive : curator.isActive,
      },
    }));

    const addDocListenerSpy = vi.spyOn(document, "addEventListener");
    const removeDocListenerSpy = vi.spyOn(document, "removeEventListener");

    const store = new AdminUsersStore({
      getToken: () => "jwt-token",
      fetcher,
    });
    const widget = new UsersManagerWidget(store, () => 1);
    widget.mount(host);
    await store.fetchUsers();
    await store.fetchAuditLogs();

    // 1. Create form validation: invalid username, short password, zero permissions
    const form = host.querySelector<HTMLFormElement>('[data-user-create-form="true"]')!;
    const usernameInput = host.querySelector<HTMLInputElement>('[data-user-create-username="true"]')!;
    const passwordInput = host.querySelector<HTMLInputElement>('[data-user-create-password="true"]')!;

    usernameInput.value = "a b";
    passwordInput.value = "Password1234";
    form.dispatchEvent(new Event("submit", { cancelable: true }));
    expect(postMock).not.toHaveBeenCalled();

    usernameInput.value = "guia_sala";
    passwordInput.value = "short";
    form.dispatchEvent(new Event("submit", { cancelable: true }));
    expect(postMock).not.toHaveBeenCalled();

    passwordInput.value = "Password1234";
    const permInputs = Array.from(
      host.querySelectorAll<HTMLInputElement>("[data-user-create-perm]"),
    );
    permInputs.forEach((cb) => {
      cb.checked = false;
    });
    form.dispatchEvent(new Event("submit", { cancelable: true }));
    expect(postMock).not.toHaveBeenCalled();

    // Valid submit
    permInputs.find((cb) => cb.value === "media")!.checked = true;
    form.dispatchEvent(new Event("submit", { cancelable: true }));
    await flushMicrotasks();
    expect(postMock).toHaveBeenCalledTimes(1);
    expect(host.querySelectorAll("[data-user-row]").length).toBe(3);

    // 2. Self account edit permissions locks own "users" checkbox
    const selfRow = host.querySelector<HTMLElement>('[data-user-row="1"]')!;
    const selfEditBtn = selfRow.querySelector<HTMLButtonElement>('[data-user-action="open-edit-perms"]')!;
    selfEditBtn.click();
    const selfEditPanel = host.querySelector<HTMLElement>('[data-user-edit-panel="1"]')!;
    const selfUsersCheckbox = selfEditPanel.querySelector<HTMLInputElement>('[data-user-perm="users"]')!;
    expect(selfUsersCheckbox.disabled).toBe(true);

    // 3. Edit permissions on curator (id 2)
    const curatorRow = host.querySelector<HTMLElement>('[data-user-row="2"]')!;
    curatorRow.querySelector<HTMLButtonElement>('[data-user-action="open-edit-perms"]')!.click();
    const editPanel = host.querySelector<HTMLElement>('[data-user-edit-panel="2"]')!;
    editPanel.querySelector<HTMLInputElement>('[data-user-perm="audio"]')!.checked = true;
    editPanel.querySelector<HTMLButtonElement>('[data-user-action="save-perms"]')!.click();
    await flushMicrotasks();
    expect(patchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ id: 2, permissions: expect.arrayContaining(["audio"]) }),
      expect.any(Object),
    );

    // 4. Reset password on curator (id 2)
    const curatorRow2 = host.querySelector<HTMLElement>('[data-user-row="2"]')!;
    curatorRow2.querySelector<HTMLButtonElement>('[data-user-action="open-reset-password"]')!.click();
    const resetPanel = host.querySelector<HTMLElement>('[data-user-reset-panel="2"]')!;
    const resetInput = resetPanel.querySelector<HTMLInputElement>('[data-user-reset-password="true"]')!;
    resetInput.value = "NewSecret2026!";
    resetPanel.querySelector<HTMLButtonElement>('[data-user-action="reset-password"]')!.click();
    await flushMicrotasks();
    expect(patchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ id: 2, password: "NewSecret2026!" }),
      expect.any(Object),
    );

    // 5. Status toggle confirmation on curator (id 2)
    const curatorRow3 = host.querySelector<HTMLElement>('[data-user-row="2"]')!;
    curatorRow3.querySelector<HTMLButtonElement>('[data-user-action="toggle-status"]')!.click();
    const confirmBtn = host.querySelector<HTMLButtonElement>(
      '[data-user-row="2"] [data-user-action="confirm-delete"]',
    )!;
    confirmBtn.click();
    await flushMicrotasks();
    expect(patchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ id: 2, isActive: false }),
      expect.any(Object),
    );

    // 6. Audit filter + pagination controls
    const actorFilter = host.querySelector<HTMLInputElement>('[data-audit-filter-actor="true"]')!;
    actorFilter.value = "director";
    actorFilter.dispatchEvent(new Event("change"));
    await flushMicrotasks();
    expect(store.getState().auditFilters.actor).toBe("director");

    // 7. Unmount removes DOM and cleans up all document click listeners added by overflow menus
    widget.unmount();
    expect(host.children.length).toBe(0);

    const addedClickListeners = addDocListenerSpy.mock.calls.filter(
      ([eventName]) => eventName === "click",
    ).length;
    const removedClickListeners = removeDocListenerSpy.mock.calls.filter(
      ([eventName]) => eventName === "click",
    ).length;
    expect(removedClickListeners).toBe(addedClickListeners);
  });
});

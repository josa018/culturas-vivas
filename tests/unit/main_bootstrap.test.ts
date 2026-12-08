import { describe, it, expect, vi } from "vitest";
import { AppRoute } from "../../src/navigation/route-matcher";

describe("Route-based dynamic code splitting (Slice 2)", () => {
  it("applyAFrameLookControlsGuard shims missing device-orientation-permission-ui during setupMagicWindowControls and restores pose/matrix on onExitVR", async () => {
    const { applyAFrameLookControlsGuard } = await import(
      "../../src/experience/register-components"
    );

    const observedPermissionDuringSetup: unknown[] = [];
    const originalSetup = vi.fn(function (this: {
      el?: { sceneEl?: { components?: Record<string, unknown> } };
    }) {
      observedPermissionDuringSetup.push(
        this.el?.sceneEl?.components?.["device-orientation-permission-ui"],
      );
    });
    const originalOnExitVR = vi.fn();

    const fakeAframe = {
      components: {
        "look-controls": {
          Component: {
            prototype: {
              setupMagicWindowControls: originalSetup,
              onExitVR: originalOnExitVR,
            },
          },
        },
      },
    };

    applyAFrameLookControlsGuard(fakeAframe);

    const scene = { components: {} as Record<string, unknown> };
    const instance = {
      el: {
        sceneEl: scene,
        object3D: {
          matrixAutoUpdate: false,
          updateMatrix: vi.fn(),
        },
      },
      hasSavedPose: true,
      restoreCameraPose: vi.fn(),
      previousHMDPosition: { set: vi.fn() },
    };

    const proto = fakeAframe.components["look-controls"].Component.prototype;
    proto.setupMagicWindowControls.call(instance);
    expect(observedPermissionDuringSetup[0]).toBeDefined();
    expect(scene.components["device-orientation-permission-ui"]).toBeUndefined();

    proto.onExitVR.call(instance);
    expect(originalOnExitVR).toHaveBeenCalledTimes(1);
    expect(instance.restoreCameraPose).toHaveBeenCalledTimes(1);
    expect(instance.previousHMDPosition.set).toHaveBeenCalledWith(0, 0, 0);
    expect(instance.el.object3D.matrixAutoUpdate).toBe(true);
    expect(instance.el.object3D.updateMatrix).toHaveBeenCalledTimes(1);
  });

  it("bootstrapApp loads only admin module on AppRoute.ADMIN and never loads A-Frame or AppRouter", async () => {
    const { bootstrapApp } = await import("../../src/main");

    const root = document.createElement("div");
    const adminInstance = { kind: "admin" };
    const AdminControllerMock = vi.fn(function () {
      return adminInstance;
    });
    const loadAdminModule = vi.fn(async () => ({
      AdminController: AdminControllerMock as unknown as new (
        root: HTMLElement,
      ) => unknown,
    }));
    const loadVisitorExperience = vi.fn(async () => {});
    const loadAppRouter = vi.fn(async () => ({
      AppRouter: vi.fn(),
    }));
    const registerPwa = vi.fn();

    await bootstrapApp({
      root,
      route: AppRoute.ADMIN,
      isProd: false,
      loadAdminModule,
      loadVisitorExperience,
      loadAppRouter,
      registerPwa,
      neutralizeWakeLock: vi.fn(),
    });

    expect(loadAdminModule).toHaveBeenCalledTimes(1);
    expect(loadVisitorExperience).not.toHaveBeenCalled();
    expect(loadAppRouter).not.toHaveBeenCalled();
    expect(registerPwa).not.toHaveBeenCalled();
  });

  it("bootstrapApp loads visitor 3D components and AppRouter on visitor routes and never loads AdminController", async () => {
    const { bootstrapApp } = await import("../../src/main");

    const root = document.createElement("div");
    const loadAdminModule = vi.fn();
    const callOrder: string[] = [];
    const loadVisitorExperience = vi.fn(async () => {
      callOrder.push("components");
    });
    const AppRouterMock = vi.fn(function () {
      return { kind: "router" };
    });
    const loadAppRouter = vi.fn(async () => {
      callOrder.push("router");
      return {
        AppRouter: AppRouterMock as unknown as new (
          root: HTMLElement,
        ) => unknown,
      };
    });
    const startSession = vi.fn(async () => null);
    const flushPending = vi.fn(async () => {});
    const neutralizeWakeLock = vi.fn();

    await bootstrapApp({
      root,
      route: AppRoute.VISITOR_ROOT,
      isProd: true,
      loadAdminModule,
      loadVisitorExperience,
      loadAppRouter,
      createSessionManager: () => ({ start: startSession }),
      createSurveySubmissionService: () => ({ flushPending }),
      registerPwa: vi.fn(),
      neutralizeWakeLock,
    });

    expect(loadAdminModule).not.toHaveBeenCalled();
    expect(loadVisitorExperience).toHaveBeenCalledTimes(1);
    expect(loadAppRouter).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual(["components", "router"]);
    expect(neutralizeWakeLock).toHaveBeenCalledTimes(1);
    expect(startSession).toHaveBeenCalledTimes(1);
    expect(flushPending).toHaveBeenCalledTimes(1);
  });
});

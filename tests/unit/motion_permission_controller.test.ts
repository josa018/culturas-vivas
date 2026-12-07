import { describe, expect, it, vi } from "vitest";
import {
  CARDBOARD_STEREO_TOKENS,
  MOTION_PERMISSION_STATE,
} from "../../src/experience/constants";
import { MotionPermissionController } from "../../src/experience/motion-permission-controller";

describe("MotionPermissionController", () => {
  it("invokes requestPermission synchronously in user gesture and emits deviceorientationpermissiongranted when granted", async () => {
    let calledSynchronously = false;
    const requestPermission = vi.fn(() => {
      calledSynchronously = true;
      return Promise.resolve("granted");
    });
    const emit = vi.fn();
    const dispatchEvent = vi.fn();
    const sceneEl = { emit, dispatchEvent } as unknown as HTMLElement;

    const controller = new MotionPermissionController({
      isSecureContext: () => true,
      requestPermission,
    });

    const promise = controller.requestFromUserGesture(sceneEl);
    // Must be called synchronously before awaiting so iOS Safari preserves user-gesture token
    expect(calledSynchronously).toBe(true);

    const state = await promise;
    expect(state).toBe(MOTION_PERMISSION_STATE.GRANTED);
    expect(controller.getLastState()).toBe(MOTION_PERMISSION_STATE.GRANTED);
    expect(emit).toHaveBeenCalledWith(
      CARDBOARD_STEREO_TOKENS.DEVICE_ORIENTATION_GRANTED_EVENT,
    );
  });

  it("returns DENIED without emitting scene event when user rejects permission", async () => {
    const requestPermission = vi.fn().mockResolvedValue("denied");
    const emit = vi.fn();
    const sceneEl = { emit } as unknown as HTMLElement;

    const controller = new MotionPermissionController({
      isSecureContext: () => true,
      requestPermission,
    });

    const state = await controller.requestFromUserGesture(sceneEl);
    expect(state).toBe(MOTION_PERMISSION_STATE.DENIED);
    expect(emit).not.toHaveBeenCalled();
  });

  it("returns INSECURE_CONTEXT without calling requestPermission on non-HTTPS origins", async () => {
    const requestPermission = vi.fn().mockResolvedValue("granted");
    const controller = new MotionPermissionController({
      isSecureContext: () => false,
      requestPermission,
    });

    const state = await controller.requestFromUserGesture(null);
    expect(state).toBe(MOTION_PERMISSION_STATE.INSECURE_CONTEXT);
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it("returns NOT_REQUIRED when DeviceOrientationEvent.requestPermission is absent and ERROR on rejection", async () => {
    const notReqController = new MotionPermissionController({
      isSecureContext: () => true,
      requestPermission: undefined,
    });
    expect(await notReqController.requestFromUserGesture(null)).toBe(
      MOTION_PERMISSION_STATE.NOT_REQUIRED,
    );

    const errController = new MotionPermissionController({
      isSecureContext: () => true,
      requestPermission: vi.fn().mockRejectedValue(new Error("NotAllowedError")),
    });
    expect(await errController.requestFromUserGesture(null)).toBe(
      MOTION_PERMISSION_STATE.ERROR,
    );
  });
});

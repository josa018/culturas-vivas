import { installMobileViewer, type MobileViewerScene } from "../mobile-viewer";

interface MobileViewerComponent {
  el: HTMLElement;
  cleanup?: () => void;
}

AFRAME.registerComponent("cv-mobile-viewer", {
  init: function (this: MobileViewerComponent) {
    const device = AFRAME.utils.device as typeof AFRAME.utils.device & {
      checkVRSupport: () => boolean;
    };
    this.cleanup = installMobileViewer(
      this.el as unknown as MobileViewerScene,
      AFRAME.THREE,
      () => device.checkVRSupport(),
    );
  },
  remove: function (this: MobileViewerComponent) {
    this.cleanup?.();
  },
});

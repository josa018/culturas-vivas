import {
  NavigationAction,
  NavigationStateMachine,
  ScreenId,
} from "./navigation/index";
import type { DispatchPayload } from "./navigation/index";
import {
  ExperienceScreenView,
  ExitModalScreenView,
  SplashScreenView,
  SurveyScreenView,
  TutorialScreenView,
  WelcomeScreenView,
} from "./screens/index";
import type { ScreenView } from "./screens/index";
import { syncCulturalAssetsToCSS } from "./screens/constants";
import { AccessModeTracker } from "./session/access-mode-tracker";
import { getSharedMediaCatalogClient } from "./experience/media-catalog-client";

export class AppRouter {
  private readonly rootContainer: HTMLElement;
  private readonly stateMachine: NavigationStateMachine;
  private readonly accessModeTracker: AccessModeTracker;
  private readonly screens = new Map<ScreenId, ScreenView>();
  private unsubscribe: (() => void) | null = null;

  constructor(
    rootContainer: HTMLElement,
    stateMachine: NavigationStateMachine = new NavigationStateMachine(),
    accessModeTracker: AccessModeTracker = new AccessModeTracker(),
  ) {
    this.rootContainer = rootContainer;
    this.stateMachine = stateMachine;
    this.accessModeTracker = accessModeTracker;
    this.syncCulturalAssets();
    this.initializeScreens();
    this.mountScreens();
    this.subscribeToTransitions();
  }

  private syncCulturalAssets(): void {
    syncCulturalAssetsToCSS();
  }

  public getStateMachine(): NavigationStateMachine {
    return this.stateMachine;
  }

  public destroy(): void {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    for (const screen of this.screens.values()) {
      screen.unmount();
    }
    this.screens.clear();
  }

  private initializeScreens(): void {
    const dispatch = (action: NavigationAction, payload?: DispatchPayload) => {
      this.stateMachine.dispatch(action, payload);
      if (
        action === NavigationAction.SELECT_VR ||
        action === NavigationAction.SELECT_2D ||
        action === NavigationAction.SWITCH_TO_TOUCH ||
        action === NavigationAction.SWITCH_TO_VR
      ) {
        const mode = this.stateMachine.getSession().viewMode;
        if (mode) {
          void this.accessModeTracker.track(mode);
        }
      }
    };

    const mediaCatalogClient = getSharedMediaCatalogClient();
    const views: ScreenView[] = [
      new SplashScreenView(dispatch, undefined, mediaCatalogClient),
      new WelcomeScreenView(dispatch),
      new TutorialScreenView(dispatch),
      new ExperienceScreenView(
        dispatch,
        undefined,
        undefined,
        undefined,
        mediaCatalogClient,
      ),
      new ExitModalScreenView(dispatch),
      new SurveyScreenView(dispatch),
    ];

    for (const view of views) {
      this.screens.set(view.id, view);
    }
  }

  private mountScreens(): void {
    for (const view of this.screens.values()) {
      view.mount(this.rootContainer);
      view.hide();
    }
  }

  private subscribeToTransitions(): void {
    let previousScreenId = this.stateMachine.getCurrentScreen();
    let previousViewMode = this.stateMachine.getSession().viewMode;

    this.unsubscribe = this.stateMachine.subscribe(
      (activeScreenId, session) => {
        const experienceScreen = this.screens.get(ScreenId.EXPERIENCE_3D) as
          | ExperienceScreenView
          | undefined;
        const viewModeChanged = previousViewMode !== session.viewMode;
        const isModeSwitchIntoExperience =
          previousScreenId === ScreenId.EXIT_MODAL &&
          activeScreenId === ScreenId.EXPERIENCE_3D &&
          viewModeChanged;

        previousScreenId = activeScreenId;
        previousViewMode = session.viewMode;

        if (
          isModeSwitchIntoExperience &&
          experienceScreen &&
          typeof experienceScreen.resetExperience === "function"
        ) {
          experienceScreen.resetExperience();
        }

        if (session.viewMode && viewModeChanged) {
          const tutorialScreen = this.screens.get(ScreenId.TUTORIAL) as
            | TutorialScreenView
            | undefined;
          if (
            tutorialScreen &&
            typeof tutorialScreen.setViewMode === "function"
          ) {
            tutorialScreen.setViewMode(session.viewMode);
          }
          if (
            experienceScreen &&
            typeof experienceScreen.setViewMode === "function"
          ) {
            experienceScreen.setViewMode(session.viewMode);
          }
          const exitModalScreen = this.screens.get(ScreenId.EXIT_MODAL) as
            | ExitModalScreenView
            | undefined;
          if (
            exitModalScreen &&
            typeof exitModalScreen.setViewMode === "function"
          ) {
            exitModalScreen.setViewMode(session.viewMode);
          }
        }
        this.updateScreenVisibility(activeScreenId);
      },
    );
  }

  private updateScreenVisibility(activeScreenId: ScreenId): void {
    for (const [id, screen] of this.screens.entries()) {
      if (id === activeScreenId) {
        screen.show();
      } else if (
        id === ScreenId.EXPERIENCE_3D &&
        activeScreenId === ScreenId.EXIT_MODAL
      ) {
        // Retain 3D scene in the background under the exit modal
        const experienceScreen = screen as ExperienceScreenView;
        if (typeof experienceScreen.retainBackground === "function") {
          experienceScreen.retainBackground();
        } else {
          experienceScreen.show();
        }
      } else {
        screen.hide();
      }
    }
  }
}

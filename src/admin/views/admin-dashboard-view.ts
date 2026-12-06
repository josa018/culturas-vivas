import { AdminAuthStore } from "../admin-auth-store";
import { AdminAudioStore } from "../audio-store";
import { AdminDashboardStore } from "../admin-dashboard-store";
import { AdminThemeStore } from "../admin-theme-store";
import { ADMIN_UI_CLASSES, ADMIN_UI_TEXT } from "../constants";
import { AdminMediaStore } from "../media-store";
import { AdminUsersStore } from "../users-store";
import { AdminHeaderWidget } from "./admin-header";
import { createStatusBanners } from "./admin-form-helpers";
import { AttendanceChartWidget } from "./attendance-chart";
import { LiveVisitorsWidget } from "./live-visitors-widget";
import { MediaManagerWidget } from "./media-manager-widget";
import { PlaylistManagerWidget } from "./playlist-manager-widget";
import { SurveysTableWidget } from "./surveys-table";
import { UsersManagerWidget } from "./users-manager-widget";

export type AdminDashboardTab = "telemetry" | "media" | "playlists" | "users";

const SVG_NS = "http://www.w3.org/2000/svg";

function createTabIconSvg(tab: AdminDashboardTab): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", ADMIN_UI_CLASSES.TAB_ICON);

  const addPath = (d: string) => {
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    svg.appendChild(p);
  };
  const addCircle = (cx: string, cy: string, r: string) => {
    const c = document.createElementNS(SVG_NS, "circle");
    c.setAttribute("cx", cx);
    c.setAttribute("cy", cy);
    c.setAttribute("r", r);
    svg.appendChild(c);
  };

  switch (tab) {
    case "telemetry":
      addPath("M3 20h18");
      addPath("M7 16v-5");
      addPath("M12 16V7");
      addPath("M17 16v-8");
      break;
    case "media": {
      const rect = document.createElementNS(SVG_NS, "rect");
      rect.setAttribute("x", "3");
      rect.setAttribute("y", "3");
      rect.setAttribute("width", "18");
      rect.setAttribute("height", "18");
      rect.setAttribute("rx", "2");
      svg.appendChild(rect);
      addCircle("8.5", "8.5", "1.5");
      addPath("M21 15l-5-5L5 21");
      break;
    }
    case "playlists":
      addPath("M9 18V5l12-2v13");
      addCircle("6", "18", "3");
      addCircle("18", "16", "3");
      break;
    case "users":
      addPath("M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2");
      addCircle("9", "7", "4");
      addPath("M22 21v-2a4 4 0 0 0-3-3.87");
      addPath("M16 3.13a4 4 0 0 1 0 7.75");
      break;
  }

  return svg;
}

export interface AdminDashboardViewOptions {
  readonly authStore: AdminAuthStore;
  readonly dashboardStore: AdminDashboardStore;
  readonly themeStore?: AdminThemeStore;
  readonly mediaStore?: AdminMediaStore;
  readonly audioStore?: AdminAudioStore;
  readonly usersStore?: AdminUsersStore;
  readonly onLogout: () => void;
  readonly onReturnToTour?: () => void;
}

export class AdminDashboardView {
  private container: HTMLElement | null = null;
  private headerWidget: AdminHeaderWidget | null = null;
  private liveVisitorsWidget: LiveVisitorsWidget | null = null;
  private chartWidget: AttendanceChartWidget | null = null;
  private surveyWidget: SurveysTableWidget | null = null;
  private mediaWidget: MediaManagerWidget | null = null;
  private playlistWidget: PlaylistManagerWidget | null = null;
  private usersWidget: UsersManagerWidget | null = null;
  private telemetryTabBtn: HTMLButtonElement | null = null;
  private mediaTabBtn: HTMLButtonElement | null = null;
  private playlistsTabBtn: HTMLButtonElement | null = null;
  private usersTabBtn: HTMLButtonElement | null = null;
  private telemetryPanelEl: HTMLElement | null = null;
  private mediaPanelEl: HTMLElement | null = null;
  private playlistsPanelEl: HTMLElement | null = null;
  private usersPanelEl: HTMLElement | null = null;
  private activeTab: AdminDashboardTab = "telemetry";
  private unsubscribeStatsToast: (() => void) | null = null;
  private unsubscribeKpi: (() => void) | null = null;
  private unsubscribeTheme: (() => void) | null = null;
  private kpiVisitsValueEl: HTMLElement | null = null;
  private kpiAvgRatingValueEl: HTMLElement | null = null;
  private kpiTotalSurveysValueEl: HTMLElement | null = null;
  private syncStatsToastFn:
    | ((error: string | null, success: string | null) => void)
    | null = null;
  private readonly authStore: AdminAuthStore;
  private readonly dashboardStore: AdminDashboardStore;
  private readonly themeStore: AdminThemeStore;
  private readonly mediaStore: AdminMediaStore;
  private readonly audioStore: AdminAudioStore;
  private readonly usersStore: AdminUsersStore;
  private readonly onLogout: () => void;
  private readonly onReturnToTour?: () => void;

  constructor(options: AdminDashboardViewOptions) {
    this.authStore = options.authStore;
    this.dashboardStore = options.dashboardStore;
    this.themeStore = options.themeStore ?? new AdminThemeStore();
    this.mediaStore =
      options.mediaStore ??
      new AdminMediaStore({
        getToken: () => this.authStore.getState().token,
        onUnauthorized: () => this.authStore.logout(),
      });
    this.audioStore =
      options.audioStore ??
      new AdminAudioStore({
        getToken: () => this.authStore.getState().token,
        onUnauthorized: () => this.authStore.logout(),
      });
    this.usersStore =
      options.usersStore ??
      new AdminUsersStore({
        getToken: () => this.authStore.getState().token,
        onUnauthorized: () => this.authStore.logout(),
      });
    this.onLogout = options.onLogout;
    this.onReturnToTour = options.onReturnToTour;
  }

  public mount(parent: HTMLElement): void {
    if (this.container) {
      return;
    }

    const wrapper = document.createElement("main");
    wrapper.className = ADMIN_UI_CLASSES.DASHBOARD_CONTAINER;
    wrapper.setAttribute("data-admin-theme", this.themeStore.getTheme());
    this.unsubscribeTheme = this.themeStore.subscribe((nextTheme) => {
      wrapper.setAttribute("data-admin-theme", nextTheme);
    });

    const topBar = document.createElement("div");
    topBar.className = ADMIN_UI_CLASSES.TOP_BAR;

    const user = this.authStore.getState().user;
    this.headerWidget = new AdminHeaderWidget({
      username: user?.username ?? ADMIN_UI_TEXT.DEFAULT_HEADER_USERNAME,
      role: user?.role ?? ADMIN_UI_TEXT.DEFAULT_HEADER_ROLE,
      themeStore: this.themeStore,
      onLogout: this.onLogout,
      onReturnToTour: this.onReturnToTour,
    });
    this.headerWidget.mount(topBar);

    const canTelemetry = this.authStore.hasPermission("telemetry");
    const canMedia = this.authStore.hasPermission("media");
    const canAudio = this.authStore.hasPermission("audio");
    const canUsers = this.authStore.hasPermission("users");

    const tabBar = document.createElement("nav");
    tabBar.className = ADMIN_UI_CLASSES.TAB_BAR;
    tabBar.setAttribute("role", "tablist");

    const panels: HTMLElement[] = [];
    const availableTabs: AdminDashboardTab[] = [];

    const buildTabButton = (
      tab: AdminDashboardTab,
      labelText: string,
    ): HTMLButtonElement => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = ADMIN_UI_CLASSES.TAB_BTN;
      btn.setAttribute("role", "tab");
      btn.setAttribute("data-admin-tab", tab);

      const labelSpan = document.createElement("span");
      labelSpan.className = ADMIN_UI_CLASSES.TAB_LABEL;
      labelSpan.textContent = labelText;

      btn.append(createTabIconSvg(tab), labelSpan);
      btn.addEventListener("click", () => {
        this.setActiveTab(tab);
      });
      return btn;
    };

    if (canTelemetry) {
      availableTabs.push("telemetry");
      const telemetryBtn = buildTabButton(
        "telemetry",
        ADMIN_UI_TEXT.TAB_TELEMETRY,
      );
      tabBar.appendChild(telemetryBtn);
      this.telemetryTabBtn = telemetryBtn;

      const telemetryPanel = document.createElement("div");
      telemetryPanel.className = ADMIN_UI_CLASSES.TAB_PANEL;
      telemetryPanel.setAttribute("role", "tabpanel");
      telemetryPanel.setAttribute("data-admin-panel", "telemetry");

      const grid = document.createElement("div");
      grid.className = `${ADMIN_UI_CLASSES.GRID_LAYOUT} ${ADMIN_UI_CLASSES.GRID_TELEMETRY}`;

      const leftStack = document.createElement("div");
      leftStack.className = ADMIN_UI_CLASSES.TELEMETRY_STACK;

      this.liveVisitorsWidget = new LiveVisitorsWidget(this.dashboardStore);
      this.liveVisitorsWidget.mount(leftStack);

      const kpiStrip = this.createKpiStrip();
      leftStack.appendChild(kpiStrip);
      this.syncKpiStrip();
      this.unsubscribeKpi = this.dashboardStore.subscribe(() => {
        this.syncKpiStrip();
      });

      this.chartWidget = new AttendanceChartWidget(
        this.dashboardStore,
        this.themeStore,
      );
      this.chartWidget.mount(leftStack);

      grid.appendChild(leftStack);

      this.surveyWidget = new SurveysTableWidget(this.dashboardStore);
      this.surveyWidget.mount(grid);

      const statsBanners = createStatusBanners({
        onDismissError: () => this.dashboardStore.clearStatsError(),
      });
      this.syncStatsToastFn = statsBanners.syncBanners;
      this.unsubscribeStatsToast = this.dashboardStore.subscribe((state) => {
        this.syncStatsToastFn?.(
          this.activeTab === "telemetry" ? state.statsError : null,
          null,
        );
      });

      telemetryPanel.append(grid, statsBanners.toastRegion);
      this.telemetryPanelEl = telemetryPanel;
      panels.push(telemetryPanel);
    }

    if (canMedia) {
      availableTabs.push("media");
      const mediaBtn = buildTabButton("media", ADMIN_UI_TEXT.TAB_MEDIA);
      tabBar.appendChild(mediaBtn);
      this.mediaTabBtn = mediaBtn;

      const mediaPanel = document.createElement("div");
      mediaPanel.className = ADMIN_UI_CLASSES.TAB_PANEL;
      mediaPanel.setAttribute("role", "tabpanel");
      mediaPanel.setAttribute("data-admin-panel", "media");

      const mediaGrid = document.createElement("div");
      mediaGrid.className = ADMIN_UI_CLASSES.GRID_LAYOUT;
      this.mediaWidget = new MediaManagerWidget(this.mediaStore);
      this.mediaWidget.mount(mediaGrid);
      mediaPanel.appendChild(mediaGrid);
      this.mediaPanelEl = mediaPanel;
      panels.push(mediaPanel);
    }

    if (canAudio) {
      availableTabs.push("playlists");
      const playlistsBtn = buildTabButton(
        "playlists",
        ADMIN_UI_TEXT.TAB_PLAYLISTS,
      );
      tabBar.appendChild(playlistsBtn);
      this.playlistsTabBtn = playlistsBtn;

      const playlistsPanel = document.createElement("div");
      playlistsPanel.className = ADMIN_UI_CLASSES.TAB_PANEL;
      playlistsPanel.setAttribute("role", "tabpanel");
      playlistsPanel.setAttribute("data-admin-panel", "playlists");

      const playlistsGrid = document.createElement("div");
      playlistsGrid.className = ADMIN_UI_CLASSES.GRID_LAYOUT;
      this.playlistWidget = new PlaylistManagerWidget(this.audioStore);
      this.playlistWidget.mount(playlistsGrid);
      playlistsPanel.appendChild(playlistsGrid);
      this.playlistsPanelEl = playlistsPanel;
      panels.push(playlistsPanel);
    }

    if (canUsers) {
      availableTabs.push("users");
      const usersBtn = buildTabButton("users", ADMIN_UI_TEXT.TAB_USERS);
      tabBar.appendChild(usersBtn);
      this.usersTabBtn = usersBtn;

      const usersPanel = document.createElement("div");
      usersPanel.className = ADMIN_UI_CLASSES.TAB_PANEL;
      usersPanel.setAttribute("role", "tabpanel");
      usersPanel.setAttribute("data-admin-panel", "users");

      this.usersWidget = new UsersManagerWidget(
        this.usersStore,
        () => this.authStore.getState().user?.id ?? null,
      );
      this.usersWidget.mount(usersPanel);
      this.usersPanelEl = usersPanel;
      panels.push(usersPanel);
    }

    if (availableTabs.length <= 1) {
      tabBar.classList.add(ADMIN_UI_CLASSES.TAB_BAR_SINGLE);
      wrapper.classList.add(ADMIN_UI_CLASSES.DASHBOARD_SINGLE_TAB);
    }

    topBar.appendChild(tabBar);
    wrapper.appendChild(topBar);
    for (const panel of panels) {
      wrapper.appendChild(panel);
    }
    parent.appendChild(wrapper);

    this.container = wrapper;
    const initialTab = availableTabs[0] ?? "telemetry";
    this.setActiveTab(initialTab);
  }

  public setActiveTab(tab: AdminDashboardTab): void {
    this.activeTab = tab;
    this.syncTabPresentation();
    if (tab === "media") {
      void this.mediaStore.fetchCatalog();
    } else if (tab === "playlists") {
      void this.audioStore.fetchPlaylist();
    } else if (tab === "users") {
      void this.usersStore.fetchUsers();
      void this.usersStore.fetchAuditLogs();
    }
  }

  public getActiveTab(): AdminDashboardTab {
    return this.activeTab;
  }

  private syncTabPresentation(): void {
    const isTelemetry = this.activeTab === "telemetry";
    const isMedia = this.activeTab === "media";
    const isPlaylists = this.activeTab === "playlists";
    const isUsers = this.activeTab === "users";

    this.telemetryTabBtn?.classList.toggle(
      ADMIN_UI_CLASSES.TAB_BTN_ACTIVE,
      isTelemetry,
    );
    this.mediaTabBtn?.classList.toggle(
      ADMIN_UI_CLASSES.TAB_BTN_ACTIVE,
      isMedia,
    );
    this.playlistsTabBtn?.classList.toggle(
      ADMIN_UI_CLASSES.TAB_BTN_ACTIVE,
      isPlaylists,
    );
    this.usersTabBtn?.classList.toggle(
      ADMIN_UI_CLASSES.TAB_BTN_ACTIVE,
      isUsers,
    );
    this.telemetryTabBtn?.setAttribute("aria-selected", String(isTelemetry));
    this.mediaTabBtn?.setAttribute("aria-selected", String(isMedia));
    this.playlistsTabBtn?.setAttribute("aria-selected", String(isPlaylists));
    this.usersTabBtn?.setAttribute("aria-selected", String(isUsers));

    this.telemetryPanelEl?.classList.toggle(
      ADMIN_UI_CLASSES.TAB_PANEL_HIDDEN,
      !isTelemetry,
    );
    this.mediaPanelEl?.classList.toggle(
      ADMIN_UI_CLASSES.TAB_PANEL_HIDDEN,
      !isMedia,
    );
    this.playlistsPanelEl?.classList.toggle(
      ADMIN_UI_CLASSES.TAB_PANEL_HIDDEN,
      !isPlaylists,
    );
    this.usersPanelEl?.classList.toggle(
      ADMIN_UI_CLASSES.TAB_PANEL_HIDDEN,
      !isUsers,
    );
    this.syncStatsToastFn?.(
      isTelemetry ? this.dashboardStore.getState().statsError : null,
      null,
    );
  }

  public unmount(): void {
    this.unsubscribeStatsToast?.();
    this.unsubscribeStatsToast = null;
    this.unsubscribeKpi?.();
    this.unsubscribeKpi = null;
    this.unsubscribeTheme?.();
    this.unsubscribeTheme = null;
    this.kpiVisitsValueEl = null;
    this.kpiAvgRatingValueEl = null;
    this.kpiTotalSurveysValueEl = null;
    this.syncStatsToastFn = null;
    if (this.headerWidget) {
      this.headerWidget.unmount();
      this.headerWidget = null;
    }
    if (this.liveVisitorsWidget) {
      this.liveVisitorsWidget.unmount();
      this.liveVisitorsWidget = null;
    }
    if (this.chartWidget) {
      this.chartWidget.unmount();
      this.chartWidget = null;
    }
    if (this.surveyWidget) {
      this.surveyWidget.unmount();
      this.surveyWidget = null;
    }
    if (this.mediaWidget) {
      this.mediaWidget.unmount();
      this.mediaWidget = null;
    }
    if (this.playlistWidget) {
      this.playlistWidget.unmount();
      this.playlistWidget = null;
    }
    if (this.usersWidget) {
      this.usersWidget.unmount();
      this.usersWidget = null;
    }
    if (this.container) {
      this.container.remove();
      this.container = null;
    }
    this.telemetryTabBtn = null;
    this.mediaTabBtn = null;
    this.playlistsTabBtn = null;
    this.usersTabBtn = null;
    this.telemetryPanelEl = null;
    this.mediaPanelEl = null;
    this.playlistsPanelEl = null;
    this.usersPanelEl = null;
  }

  public show(): void {
    if (this.container) {
      this.container.style.display = "flex";
    }
  }

  public hide(): void {
    if (this.container) {
      this.container.style.display = "none";
    }
  }

  public getElement(): HTMLElement | null {
    return this.container;
  }

  public getLiveVisitorsWidget(): LiveVisitorsWidget | null {
    return this.liveVisitorsWidget;
  }

  public getChartWidget(): AttendanceChartWidget | null {
    return this.chartWidget;
  }

  public getSurveyWidget(): SurveysTableWidget | null {
    return this.surveyWidget;
  }

  public getMediaWidget(): MediaManagerWidget | null {
    return this.mediaWidget;
  }

  private createKpiStrip(): HTMLElement {
    const strip = document.createElement("section");
    strip.className = ADMIN_UI_CLASSES.KPI_STRIP;
    strip.setAttribute("aria-label", ADMIN_UI_TEXT.TAB_TELEMETRY);

    const buildCard = (
      label: string,
      metricKey: string,
    ): { card: HTMLElement; valueEl: HTMLElement } => {
      const card = document.createElement("article");
      card.className = ADMIN_UI_CLASSES.KPI_CARD;
      card.setAttribute("data-kpi-metric", metricKey);

      const valueEl = document.createElement("strong");
      valueEl.className = ADMIN_UI_CLASSES.KPI_VALUE;
      valueEl.textContent = "0";

      const labelEl = document.createElement("span");
      labelEl.className = ADMIN_UI_CLASSES.KPI_LABEL;
      labelEl.textContent = label;

      card.append(valueEl, labelEl);
      return { card, valueEl };
    };

    const visits = buildCard(
      ADMIN_UI_TEXT.KPI_VISITS_PERIOD_LABEL,
      "period-visits",
    );
    const avg = buildCard(ADMIN_UI_TEXT.KPI_AVG_RATING_LABEL, "avg-rating");
    const surveys = buildCard(
      ADMIN_UI_TEXT.KPI_TOTAL_SURVEYS_LABEL,
      "total-surveys",
    );

    this.kpiVisitsValueEl = visits.valueEl;
    this.kpiAvgRatingValueEl = avg.valueEl;
    this.kpiTotalSurveysValueEl = surveys.valueEl;

    strip.append(visits.card, avg.card, surveys.card);
    return strip;
  }

  private syncKpiStrip(): void {
    const state = this.dashboardStore.getState();
    if (this.kpiVisitsValueEl) {
      const totalVisits = state.hourlyAttendance.values.reduce(
        (sum, count) => sum + count,
        0,
      );
      this.kpiVisitsValueEl.textContent = String(totalVisits);
    }
    if (this.kpiAvgRatingValueEl) {
      this.kpiAvgRatingValueEl.textContent =
        state.averageRating > 0
          ? `${state.averageRating.toFixed(1)} / 5`
          : ADMIN_UI_TEXT.SURVEY_AVG_EMPTY;
    }
    if (this.kpiTotalSurveysValueEl) {
      const totalSurveys = Math.max(
        state.totalSurveys,
        state.surveysPagination.totalItems,
        state.surveys.length,
      );
      this.kpiTotalSurveysValueEl.textContent = String(totalSurveys);
    }
  }
}

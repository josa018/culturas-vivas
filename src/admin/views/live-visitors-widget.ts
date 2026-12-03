import { AdminDashboardStore, type DashboardState } from "../admin-dashboard-store";
import { ADMIN_UI_CLASSES, ADMIN_UI_TEXT } from "../constants";

/**
 * Standalone /admin telemetry card displaying active concurrent visitors
 * and an offline-only connection status indicator.
 */
export class LiveVisitorsWidget {
  private container: HTMLElement | null = null;
  private valueElement: HTMLElement | null = null;
  private connectionElement: HTMLElement | null = null;
  private connectionTextElement: HTMLElement | null = null;
  private unsubscribe: (() => void) | null = null;
  private readonly store: AdminDashboardStore;

  constructor(store: AdminDashboardStore) {
    this.store = store;
  }

  public mount(parent: HTMLElement): void {
    if (this.container) {
      return;
    }

    const card = document.createElement("section");
    card.className = `${ADMIN_UI_CLASSES.CARD} ${ADMIN_UI_CLASSES.LIVE_VISITORS_CARD}`;

    const header = document.createElement("header");
    header.className = ADMIN_UI_CLASSES.CARD_HEADER;

    const titleGroup = document.createElement("div");
    titleGroup.className = ADMIN_UI_CLASSES.CARD_TITLE_GROUP;

    const title = document.createElement("h2");
    title.className = ADMIN_UI_CLASSES.CARD_TITLE;
    title.textContent = ADMIN_UI_TEXT.LIVE_VISITORS_TITLE;
    titleGroup.appendChild(title);

    const connectionStatus = document.createElement("div");
    connectionStatus.className = `${ADMIN_UI_CLASSES.CONNECTION_STATUS} ${ADMIN_UI_CLASSES.CONNECTION_OFFLINE}`;
    connectionStatus.setAttribute("data-admin-metric", "connection-status");

    const connectionDot = document.createElement("span");
    connectionDot.className = ADMIN_UI_CLASSES.CONNECTION_DOT;

    const connectionText = document.createElement("span");
    connectionText.className = ADMIN_UI_CLASSES.CONNECTION_TEXT;

    connectionStatus.append(connectionDot, connectionText);
    header.append(titleGroup, connectionStatus);

    const kpiRow = document.createElement("div");
    kpiRow.className = ADMIN_UI_CLASSES.CHART_KPI_GROUP;

    const valueSpan = document.createElement("span");
    valueSpan.className = ADMIN_UI_CLASSES.COUNTER_VALUE;
    valueSpan.setAttribute("data-admin-metric", "active-online-users");

    const labelSpan = document.createElement("span");
    labelSpan.className = ADMIN_UI_CLASSES.COUNTER_LABEL;
    labelSpan.textContent = ADMIN_UI_TEXT.COUNTER_LABEL;

    const row = document.createElement("div");
    row.className = ADMIN_UI_CLASSES.LIVE_VISITORS_ROW;

    kpiRow.append(valueSpan, labelSpan);
    row.append(header, kpiRow);
    card.appendChild(row);
    parent.appendChild(card);

    this.container = card;
    this.valueElement = valueSpan;
    this.connectionElement = connectionStatus;
    this.connectionTextElement = connectionText;

    this.updateMetrics(this.store.getState());
    this.unsubscribe = this.store.subscribe((state) => {
      this.updateMetrics(state);
    });
  }

  public unmount(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (this.container) {
      this.container.remove();
      this.container = null;
    }
    this.valueElement = null;
    this.connectionElement = null;
    this.connectionTextElement = null;
  }

  public getElement(): HTMLElement | null {
    return this.container;
  }

  private updateMetrics(state: DashboardState): void {
    if (this.valueElement) {
      this.valueElement.textContent = String(state.activeVisitorsCount);
    }

    if (this.connectionElement && this.connectionTextElement) {
      const isOffline = state.connectionStatus === "offline";
      this.connectionElement.hidden = !isOffline;
      this.connectionElement.classList.toggle(
        ADMIN_UI_CLASSES.CONNECTION_ONLINE,
        false,
      );
      this.connectionElement.classList.toggle(
        ADMIN_UI_CLASSES.CONNECTION_OFFLINE,
        isOffline,
      );
      this.connectionTextElement.textContent = isOffline
        ? ADMIN_UI_TEXT.CONNECTION_OFFLINE
        : "";
    }
  }
}

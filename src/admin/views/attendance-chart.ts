import {
  Chart,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
} from "chart.js";
import { AdminDashboardStore } from "../admin-dashboard-store";
import type { ChartTimeRange, DashboardState } from "../admin-dashboard-store";
import type { AdminTheme, AdminThemeStore } from "../admin-theme-store";
import {
  ADMIN_CHART_THEME_TOKENS,
  ADMIN_THEME_CONSTANTS,
  ADMIN_UI_CLASSES,
  ADMIN_UI_TEXT,
} from "../constants";

const CHART_RANGE_ORDER: readonly ChartTimeRange[] = [
  "day",
  "week",
  "month",
  "year",
];

// Strict tree-shaking registration
Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);

const CHART_LAYOUT_TOKENS = {
  BAR_BORDER_RADIUS: 6,
  MAX_BAR_THICKNESS: 34,
  TICK_FONT_SIZE: 12,
  TICK_FONT_FAMILY: "inherit",
  AXIS_TITLE_FONT_SIZE: 12,
  AXIS_TITLE_FONT_WEIGHT: 600,
  AXIS_TITLE_PADDING: 6,
  TOOLTIP_PADDING: 10,
  TOOLTIP_CORNER_RADIUS: 8,
} as const;

export class AttendanceChartWidget {
  private container: HTMLElement | null = null;
  private canvasElement: HTMLCanvasElement | null = null;
  private titleElement: HTMLElement | null = null;
  private subtitleElement: HTMLElement | null = null;
  private rangeButtons = new Map<ChartTimeRange, HTMLButtonElement>();
  private totalElement: HTMLElement | null = null;
  private peakElement: HTMLElement | null = null;
  private chartInstance: Chart | null = null;
  private unsubscribe: (() => void) | null = null;
  private unsubscribeTheme: (() => void) | null = null;
  private readonly store: AdminDashboardStore;
  private readonly themeStore?: AdminThemeStore;

  constructor(store: AdminDashboardStore, themeStore?: AdminThemeStore) {
    this.store = store;
    this.themeStore = themeStore;
  }

  public mount(parent: HTMLElement): void {
    if (this.container) {
      return;
    }

    const card = document.createElement("section");
    card.className = `${ADMIN_UI_CLASSES.CARD} ${ADMIN_UI_CLASSES.CHART_WIDGET}`;

    // Header: Title (left) + Range selector + Peak badge (right)
    const header = document.createElement("header");
    header.className = ADMIN_UI_CLASSES.CARD_HEADER;

    const titleGroup = document.createElement("div");
    titleGroup.className = ADMIN_UI_CLASSES.CARD_TITLE_GROUP;

    const title = document.createElement("h2");
    title.className = ADMIN_UI_CLASSES.CARD_TITLE;
    title.textContent = ADMIN_UI_TEXT.CHART_TITLE;
    this.titleElement = title;

    const subtitle = document.createElement("p");
    subtitle.className = ADMIN_UI_CLASSES.CARD_SUBTITLE;
    subtitle.textContent = ADMIN_UI_TEXT.CHART_SUBTITLE;
    this.subtitleElement = subtitle;

    titleGroup.append(title, subtitle);

    const headerMeta = document.createElement("div");
    headerMeta.className = ADMIN_UI_CLASSES.CHART_HEADER_META;

    const rangeGroup = document.createElement("div");
    rangeGroup.className = ADMIN_UI_CLASSES.CHART_RANGE_GROUP;
    rangeGroup.setAttribute("role", "group");
    rangeGroup.setAttribute("aria-label", ADMIN_UI_TEXT.CHART_RANGE_ARIA);
    this.rangeButtons.clear();

    for (const range of CHART_RANGE_ORDER) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = ADMIN_UI_CLASSES.CHART_RANGE_BTN;
      btn.textContent = ADMIN_UI_TEXT.CHART_RANGE_LABELS[range];
      btn.setAttribute("data-chart-range", range);
      btn.setAttribute("aria-pressed", String(range === "day"));
      btn.addEventListener("click", () => {
        void this.store.setRange(range);
      });
      this.rangeButtons.set(range, btn);
      rangeGroup.appendChild(btn);
    }

    const badgesGroup = document.createElement("div");
    badgesGroup.className = ADMIN_UI_CLASSES.CHART_BADGES_GROUP;

    const totalBadge = document.createElement("span");
    totalBadge.className = ADMIN_UI_CLASSES.CHART_TOTAL_BADGE;
    totalBadge.setAttribute("data-chart-metric", "period-total");
    this.totalElement = totalBadge;

    const peakBadge = document.createElement("span");
    peakBadge.className = ADMIN_UI_CLASSES.CHART_PEAK_BADGE;
    this.peakElement = peakBadge;

    badgesGroup.append(totalBadge, peakBadge);
    headerMeta.append(rangeGroup, badgesGroup);
    header.append(titleGroup, headerMeta);

    // Body: Chart Container + Canvas
    const body = document.createElement("div");
    body.className = `${ADMIN_UI_CLASSES.CARD_BODY} ${ADMIN_UI_CLASSES.CHART_CONTAINER}`;

    const canvas = document.createElement("canvas");
    canvas.className = ADMIN_UI_CLASSES.CHART_CANVAS;
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", ADMIN_UI_TEXT.CHART_TITLE);
    this.canvasElement = canvas;

    body.appendChild(canvas);
    card.append(header, body);
    parent.appendChild(card);
    this.container = card;

    this.updateMetrics(this.store.getState());
    this.renderChart();

    this.unsubscribe = this.store.subscribe((state) => {
      this.updateMetrics(state);
      this.updateChart(
        state.hourlyAttendance.labels,
        state.hourlyAttendance.values,
        state.selectedRange,
      );
    });

    if (this.themeStore) {
      this.unsubscribeTheme = this.themeStore.subscribe((nextTheme) => {
        this.applyThemeTokens(nextTheme);
      });
    }
  }

  public unmount(): void {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    if (this.unsubscribeTheme) {
      this.unsubscribeTheme();
      this.unsubscribeTheme = null;
    }
    if (this.chartInstance) {
      this.chartInstance.destroy();
      this.chartInstance = null;
    }
    if (this.container) {
      this.container.remove();
      this.container = null;
    }
    this.canvasElement = null;
    this.titleElement = null;
    this.subtitleElement = null;
    this.rangeButtons.clear();
    this.totalElement = null;
    this.peakElement = null;
  }

  public getElement(): HTMLElement | null {
    return this.container;
  }

  public getChartInstance(): Chart | null {
    return this.chartInstance;
  }

  private updateMetrics(state: DashboardState): void {
    if (this.titleElement) {
      this.titleElement.textContent =
        ADMIN_UI_TEXT.CHART_TITLE_BY_RANGE[state.selectedRange];
    }
    if (this.subtitleElement) {
      this.subtitleElement.textContent =
        ADMIN_UI_TEXT.CHART_SUBTITLE_BY_RANGE[state.selectedRange];
    }
    for (const [range, btn] of this.rangeButtons.entries()) {
      const isSelected = state.selectedRange === range;
      btn.classList.toggle(ADMIN_UI_CLASSES.CHART_RANGE_BTN_ACTIVE, isSelected);
      btn.setAttribute("aria-pressed", String(isSelected));
    }

    if (this.totalElement) {
      const totalVisits = state.hourlyAttendance.values.reduce(
        (sum, count) => sum + count,
        0,
      );
      this.totalElement.textContent = `${ADMIN_UI_TEXT.CHART_TOTAL_PREFIX}${totalVisits}${ADMIN_UI_TEXT.PEAK_LABEL_SUFFIX}`;
    }

    if (this.peakElement) {
      const peak = Math.max(
        state.dailyPeak,
        state.hourlyAttendance.values.length > 0
          ? Math.max(...state.hourlyAttendance.values)
          : 0,
      );
      this.peakElement.textContent = `${ADMIN_UI_TEXT.PEAK_PREFIX_BY_RANGE[state.selectedRange]}${peak}${ADMIN_UI_TEXT.PEAK_LABEL_SUFFIX}`;
    }
  }

  private renderChart(): void {
    if (!this.canvasElement) {
      return;
    }

    // Defensive check for headless testing environments
    if (typeof this.canvasElement.getContext !== "function") {
      return;
    }

    const state = this.store.getState();
    const dataset = state.hourlyAttendance;
    const palette = ADMIN_CHART_THEME_TOKENS[this.getActiveTheme()];

    this.chartInstance = new Chart(this.canvasElement, {
      type: "bar",
      data: {
        labels: [...dataset.labels],
        datasets: [
          {
            label: ADMIN_UI_TEXT.CHART_DATASET_LABEL,
            data: [...dataset.values],
            backgroundColor: palette.BAR_BG_COLOR,
            hoverBackgroundColor: palette.BAR_HOVER_COLOR,
            borderRadius: CHART_LAYOUT_TOKENS.BAR_BORDER_RADIUS,
            maxBarThickness: CHART_LAYOUT_TOKENS.MAX_BAR_THICKNESS,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          tooltip: {
            backgroundColor: palette.TOOLTIP_BG,
            titleColor: palette.TOOLTIP_TITLE_COLOR,
            bodyColor: palette.TOOLTIP_BODY_COLOR,
            displayColors: false,
            padding: CHART_LAYOUT_TOKENS.TOOLTIP_PADDING,
            cornerRadius: CHART_LAYOUT_TOKENS.TOOLTIP_CORNER_RADIUS,
          },
        },
        scales: {
          x: {
            grid: {
              display: false,
            },
            title: {
              display: true,
              text: ADMIN_UI_TEXT.CHART_AXIS_X_BY_RANGE[state.selectedRange],
              color: palette.AXIS_TITLE_COLOR,
              padding: { top: CHART_LAYOUT_TOKENS.AXIS_TITLE_PADDING },
              font: {
                family: CHART_LAYOUT_TOKENS.TICK_FONT_FAMILY,
                size: CHART_LAYOUT_TOKENS.AXIS_TITLE_FONT_SIZE,
                weight: CHART_LAYOUT_TOKENS.AXIS_TITLE_FONT_WEIGHT,
              },
            },
            ticks: {
              color: palette.TICK_COLOR,
              font: {
                family: CHART_LAYOUT_TOKENS.TICK_FONT_FAMILY,
                size: CHART_LAYOUT_TOKENS.TICK_FONT_SIZE,
              },
            },
          },
          y: {
            beginAtZero: true,
            grid: {
              color: palette.GRID_COLOR,
            },
            title: {
              display: true,
              text: ADMIN_UI_TEXT.CHART_AXIS_Y_LABEL,
              color: palette.AXIS_TITLE_COLOR,
              padding: { bottom: CHART_LAYOUT_TOKENS.AXIS_TITLE_PADDING },
              font: {
                family: CHART_LAYOUT_TOKENS.TICK_FONT_FAMILY,
                size: CHART_LAYOUT_TOKENS.AXIS_TITLE_FONT_SIZE,
                weight: CHART_LAYOUT_TOKENS.AXIS_TITLE_FONT_WEIGHT,
              },
            },
            ticks: {
              color: palette.TICK_COLOR,
              precision: 0,
              font: {
                family: CHART_LAYOUT_TOKENS.TICK_FONT_FAMILY,
                size: CHART_LAYOUT_TOKENS.TICK_FONT_SIZE,
              },
            },
          },
        },
      },
    });
  }

  private getActiveTheme(): AdminTheme {
    return this.themeStore?.getTheme() ?? ADMIN_THEME_CONSTANTS.FALLBACK_THEME;
  }

  private applyThemeTokens(theme: AdminTheme): void {
    if (!this.chartInstance) {
      return;
    }
    const palette = ADMIN_CHART_THEME_TOKENS[theme];
    const primaryDataset = this.chartInstance.data.datasets[0] as
      | { backgroundColor?: string; hoverBackgroundColor?: string }
      | undefined;
    if (primaryDataset) {
      primaryDataset.backgroundColor = palette.BAR_BG_COLOR;
      primaryDataset.hoverBackgroundColor = palette.BAR_HOVER_COLOR;
    }

    const tooltip = this.chartInstance.options.plugins?.tooltip as
      | { backgroundColor?: string; titleColor?: string; bodyColor?: string }
      | undefined;
    if (tooltip) {
      tooltip.backgroundColor = palette.TOOLTIP_BG;
      tooltip.titleColor = palette.TOOLTIP_TITLE_COLOR;
      tooltip.bodyColor = palette.TOOLTIP_BODY_COLOR;
    }

    const xScale = this.chartInstance.options.scales?.x as
      | { title?: { color?: string }; ticks?: { color?: string } }
      | undefined;
    if (xScale?.title) {
      xScale.title.color = palette.AXIS_TITLE_COLOR;
    }
    if (xScale?.ticks) {
      xScale.ticks.color = palette.TICK_COLOR;
    }

    const yScale = this.chartInstance.options.scales?.y as
      | {
          grid?: { color?: string };
          title?: { color?: string };
          ticks?: { color?: string };
        }
      | undefined;
    if (yScale?.grid) {
      yScale.grid.color = palette.GRID_COLOR;
    }
    if (yScale?.title) {
      yScale.title.color = palette.AXIS_TITLE_COLOR;
    }
    if (yScale?.ticks) {
      yScale.ticks.color = palette.TICK_COLOR;
    }

    this.chartInstance.update();
  }

  private updateChart(
    newLabels: readonly string[],
    newValues: readonly number[],
    selectedRange: ChartTimeRange,
  ): void {
    if (!this.chartInstance) {
      return;
    }
    this.chartInstance.data.labels = [...newLabels];
    this.chartInstance.data.datasets[0].data = [...newValues];
    const xScale = this.chartInstance.options.scales?.x as
      | { title?: { text?: string } }
      | undefined;
    if (xScale?.title) {
      xScale.title.text = ADMIN_UI_TEXT.CHART_AXIS_X_BY_RANGE[selectedRange];
    }
    this.chartInstance.update();
  }
}

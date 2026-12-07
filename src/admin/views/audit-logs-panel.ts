import type { AdminPermission } from "../../shared/admin-permissions";
import {
  ADMIN_UI_CLASSES,
  ADMIN_UI_TEXT,
  formatAuditReorderCount,
} from "../constants";
import type { AdminAuditLogRecord, AdminUsersState } from "../users-store";
import {
  createLabeledField,
  createListPaginationBar,
} from "./admin-form-helpers";

const MUSEUM_UTC_OFFSET_MS = -7 * 3_600_000;

export const PERMISSION_LABELS: Readonly<Record<AdminPermission, string>> = {
  telemetry: ADMIN_UI_TEXT.USER_PERM_TELEMETRY,
  media: ADMIN_UI_TEXT.USER_PERM_MEDIA,
  audio: ADMIN_UI_TEXT.USER_PERM_AUDIO,
  users: ADMIN_UI_TEXT.USER_PERM_USERS,
};

const DANGER_AUDIT_ACTIONS = new Set([
  "LOGIN_FAILED",
  "MEDIA_DELETE",
  "PORTAL_COVER_DELETE",
  "AUDIO_TRACK_DELETE",
]);

const SUCCESS_AUDIT_ACTIONS = new Set([
  "LOGIN_SUCCESS",
  "USER_CREATE",
  "MEDIA_CREATE",
  "AUDIO_TRACK_CREATE",
]);

const FAILURE_REASON_LABELS: Readonly<Record<string, string>> =
  ADMIN_UI_TEXT.AUDIT_FAILURE_REASONS;

export function formatMuseumTimestamp(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return trimmed;
  }
  const isoCandidate = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)
    ? `${trimmed.replace(" ", "T")}Z`
    : trimmed;
  const parsedMs = Date.parse(isoCandidate);
  if (!Number.isFinite(parsedMs)) {
    return trimmed;
  }
  const shifted = new Date(parsedMs + MUSEUM_UTC_OFFSET_MS);
  const day = shifted.getUTCDate();
  const month = ADMIN_UI_TEXT.MONTH_ABBREVIATIONS[shifted.getUTCMonth()] ?? "";
  const hours = String(shifted.getUTCHours()).padStart(2, "0");
  const minutes = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${day} ${month} ${hours}:${minutes}`;
}

export function formatAuditTarget(entry: AdminAuditLogRecord): string {
  const targetLabels = ADMIN_UI_TEXT.AUDIT_TARGET_LABELS as Record<
    string,
    string
  >;
  const typeLabel = entry.targetType
    ? (targetLabels[entry.targetType] ?? entry.targetType)
    : "";
  if (typeLabel && entry.targetId) {
    return `${typeLabel} #${entry.targetId}`;
  }
  return entry.targetId || typeLabel || ADMIN_UI_TEXT.FEEDBACK_EMPTY;
}

export function formatAuditDetails(entry: AdminAuditLogRecord): string {
  if (!entry.details) {
    return ADMIN_UI_TEXT.FEEDBACK_EMPTY;
  }
  const parts: string[] = [];
  const d = entry.details;

  if (typeof d.username === "string") {
    parts.push(d.username);
  }
  if (typeof d.title === "string" && d.title.trim().length > 0) {
    parts.push(`"${d.title}"`);
  }
  if (typeof d.roomId === "string") {
    const stand = typeof d.standId === "string" ? `/${d.standId}` : "";
    parts.push(`${d.roomId}${stand}`);
  }
  if (Array.isArray(d.permissions)) {
    const permNames = d.permissions
      .map((p) => PERMISSION_LABELS[p as AdminPermission] ?? String(p))
      .join(", ");
    if (permNames) {
      parts.push(permNames);
    }
  }
  if (typeof d.isActive === "boolean") {
    parts.push(
      d.isActive
        ? ADMIN_UI_TEXT.USERS_STATUS_ACTIVE
        : ADMIN_UI_TEXT.USERS_STATUS_INACTIVE,
    );
  }
  if (typeof d.playbackMode === "string") {
    parts.push(
      d.playbackMode === "SHUFFLE"
        ? ADMIN_UI_TEXT.AUDIO_MODE_SHUFFLE
        : ADMIN_UI_TEXT.AUDIO_MODE_SEQUENTIAL,
    );
  }
  if (typeof d.reorderCount === "number") {
    parts.push(formatAuditReorderCount(d.reorderCount));
  }
  if (typeof d.reason === "string") {
    parts.push(FAILURE_REASON_LABELS[d.reason] ?? d.reason);
  }

  return parts.length > 0 ? parts.join(" · ") : ADMIN_UI_TEXT.FEEDBACK_EMPTY;
}

export interface AuditLogsPanelOptions {
  readonly onSetFilters: (patch: { actor?: string; action?: string }) => void;
  readonly onChangePage: (delta: -1 | 1) => void;
}

/**
 * Filterable, paginated audit log table panel composed inside `UsersManagerWidget`.
 */
export class AuditLogsPanel {
  public readonly element: HTMLElement;
  private readonly actorInput: HTMLInputElement;
  private readonly actionSelect: HTMLSelectElement;
  private readonly clearBtn: HTMLButtonElement;
  private readonly tbodyEl: HTMLElement;
  private readonly syncPagination: (page: number, totalPages: number) => void;

  constructor(options: AuditLogsPanelOptions) {
    const section = document.createElement("section");
    section.className = ADMIN_UI_CLASSES.AUDIT_SECTION;
    section.setAttribute("data-audit-logs-section", "true");

    const header = document.createElement("div");
    header.className = ADMIN_UI_CLASSES.CARD_HEADER;

    const titleGroup = document.createElement("div");
    titleGroup.className = ADMIN_UI_CLASSES.CARD_TITLE_GROUP;

    const title = document.createElement("h2");
    title.className = ADMIN_UI_CLASSES.CARD_TITLE;
    title.textContent = ADMIN_UI_TEXT.AUDIT_SECTION_TITLE;

    const subtitle = document.createElement("p");
    subtitle.className = ADMIN_UI_CLASSES.AUDIT_SUBTITLE;
    subtitle.textContent = ADMIN_UI_TEXT.AUDIT_SECTION_SUBTITLE;

    titleGroup.append(title, subtitle);
    header.appendChild(titleGroup);

    const filtersBar = document.createElement("div");
    filtersBar.className = ADMIN_UI_CLASSES.AUDIT_FILTERS;

    const actorInput = document.createElement("input");
    actorInput.type = "text";
    actorInput.className = ADMIN_UI_CLASSES.INPUT_TEXT;
    actorInput.placeholder = ADMIN_UI_TEXT.AUDIT_FILTER_ACTOR_PLACEHOLDER;
    actorInput.setAttribute("data-audit-filter-actor", "true");
    actorInput.addEventListener("change", () => {
      options.onSetFilters({ actor: actorInput.value.trim() });
    });
    this.actorInput = actorInput;

    const actionSelect = document.createElement("select");
    actionSelect.className = ADMIN_UI_CLASSES.SURVEY_SELECT;
    actionSelect.setAttribute("data-audit-filter-action", "true");

    const allOption = document.createElement("option");
    allOption.value = "";
    allOption.textContent = ADMIN_UI_TEXT.AUDIT_FILTER_ACTION_ALL;
    actionSelect.appendChild(allOption);

    for (const [actionKey, actionLabel] of Object.entries(
      ADMIN_UI_TEXT.AUDIT_ACTION_LABELS,
    )) {
      const opt = document.createElement("option");
      opt.value = actionKey;
      opt.textContent = actionLabel;
      actionSelect.appendChild(opt);
    }

    actionSelect.addEventListener("change", () => {
      options.onSetFilters({ action: actionSelect.value });
    });
    this.actionSelect = actionSelect;

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = ADMIN_UI_CLASSES.AUDIT_CLEAR_BTN;
    clearBtn.textContent = ADMIN_UI_TEXT.AUDIT_FILTER_CLEAR_BTN;
    clearBtn.setAttribute("data-audit-filter-clear", "true");
    clearBtn.hidden = true;
    clearBtn.addEventListener("click", () => {
      options.onSetFilters({ actor: "", action: "" });
    });
    this.clearBtn = clearBtn;

    filtersBar.append(
      createLabeledField({
        id: "cv-audit-filter-actor",
        labelText: ADMIN_UI_TEXT.AUDIT_FILTER_ACTOR_LABEL,
        control: actorInput,
      }),
      createLabeledField({
        id: "cv-audit-filter-action",
        labelText: ADMIN_UI_TEXT.AUDIT_FILTER_ACTION_LABEL,
        control: actionSelect,
      }),
      clearBtn,
    );

    const tableWrapper = document.createElement("div");
    tableWrapper.className = ADMIN_UI_CLASSES.AUDIT_TABLE_WRAPPER;

    const table = document.createElement("table");
    table.className = ADMIN_UI_CLASSES.AUDIT_TABLE;

    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    const colTitles = [
      ADMIN_UI_TEXT.AUDIT_COL_TIME,
      ADMIN_UI_TEXT.AUDIT_COL_ACTOR,
      ADMIN_UI_TEXT.AUDIT_COL_ACTION,
      ADMIN_UI_TEXT.AUDIT_COL_TARGET,
      ADMIN_UI_TEXT.AUDIT_COL_DETAILS,
    ];
    for (const label of colTitles) {
      const th = document.createElement("th");
      th.className = ADMIN_UI_CLASSES.TABLE_TH;
      th.textContent = label;
      headRow.appendChild(th);
    }
    thead.appendChild(headRow);

    const tbody = document.createElement("tbody");
    this.tbodyEl = tbody;

    table.append(thead, tbody);
    tableWrapper.appendChild(table);

    const pagination = createListPaginationBar({
      attrName: "data-audit-pagination",
      ariaLabel: ADMIN_UI_TEXT.AUDIT_PAGINATION_ARIA,
      onPrev: () => options.onChangePage(-1),
      onNext: () => options.onChangePage(1),
    });
    this.syncPagination = pagination.sync;

    section.append(header, filtersBar, tableWrapper, pagination.bar);
    this.element = section;
  }

  public render(state: AdminUsersState): void {
    this.actorInput.value = state.auditFilters.actor;
    this.actionSelect.value = state.auditFilters.action;

    const hasActiveFilter =
      state.auditFilters.actor.trim().length > 0 ||
      state.auditFilters.action.trim().length > 0;
    this.clearBtn.hidden = !hasActiveFilter;

    while (this.tbodyEl.firstChild) {
      this.tbodyEl.firstChild.remove();
    }

    if (state.auditLogs.length === 0) {
      const emptyRow = document.createElement("tr");
      const emptyCell = document.createElement("td");
      emptyCell.className = ADMIN_UI_CLASSES.TABLE_TD;
      emptyCell.setAttribute("colspan", "5");
      emptyCell.textContent = state.loadingAuditLogs
        ? ADMIN_UI_TEXT.AUDIT_LOADING
        : ADMIN_UI_TEXT.AUDIT_EMPTY;
      emptyRow.appendChild(emptyCell);
      this.tbodyEl.appendChild(emptyRow);
    } else {
      for (const entry of state.auditLogs) {
        this.tbodyEl.appendChild(this.buildAuditRow(entry));
      }
    }

    this.syncPagination(
      state.auditPagination.page,
      state.auditPagination.totalPages,
    );
  }

  private buildAuditRow(entry: AdminAuditLogRecord): HTMLTableRowElement {
    const row = document.createElement("tr");

    const timeCell = document.createElement("td");
    timeCell.className = `${ADMIN_UI_CLASSES.TABLE_TD} ${ADMIN_UI_CLASSES.TABLE_TD_TIME}`;
    timeCell.textContent = formatMuseumTimestamp(entry.createdAt);

    const actorCell = document.createElement("td");
    actorCell.className = ADMIN_UI_CLASSES.TABLE_TD;
    actorCell.textContent = entry.actorUsername;

    const actionCell = document.createElement("td");
    actionCell.className = ADMIN_UI_CLASSES.TABLE_TD;
    const actionLabels = ADMIN_UI_TEXT.AUDIT_ACTION_LABELS as Record<
      string,
      string
    >;
    const actionChip = document.createElement("span");
    const chipModifier = DANGER_AUDIT_ACTIONS.has(entry.action)
      ? ADMIN_UI_CLASSES.AUDIT_ACTION_CHIP_DANGER
      : SUCCESS_AUDIT_ACTIONS.has(entry.action)
        ? ADMIN_UI_CLASSES.AUDIT_ACTION_CHIP_SUCCESS
        : ADMIN_UI_CLASSES.AUDIT_ACTION_CHIP_INFO;
    actionChip.className = `${ADMIN_UI_CLASSES.AUDIT_ACTION_CHIP} ${chipModifier}`;
    actionChip.textContent = actionLabels[entry.action] ?? entry.action;
    actionCell.appendChild(actionChip);

    const targetCell = document.createElement("td");
    targetCell.className = ADMIN_UI_CLASSES.TABLE_TD;
    targetCell.textContent = formatAuditTarget(entry);

    const detailsCell = document.createElement("td");
    detailsCell.className = `${ADMIN_UI_CLASSES.TABLE_TD} ${ADMIN_UI_CLASSES.TABLE_TD_FEEDBACK}`;
    detailsCell.textContent = formatAuditDetails(entry);

    row.append(timeCell, actorCell, actionCell, targetCell, detailsCell);
    return row;
  }
}

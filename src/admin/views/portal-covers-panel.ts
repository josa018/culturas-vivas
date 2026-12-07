import {
  CULTURE_PORTAL_TITLES,
  CULTURE_ROOM_IDS,
  type CultureRoomId,
  ROOM_TITLES,
  type RoomId,
} from "../../shared/room-catalog";
import { ADMIN_UI_CLASSES, ADMIN_UI_TEXT } from "../constants";
import type { AdminPortalCoverRecord } from "../media-store";

const SVG_NS = "http://www.w3.org/2000/svg";

function createPortalChevronSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add(ADMIN_UI_CLASSES.PORTAL_COVERS_CHEVRON);

  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", "M6 9l6 6 6-6");
  svg.appendChild(path);
  return svg;
}

export interface PortalCoversPanelOptions {
  readonly onUploadCover: (roomId: RoomId, file: File) => void;
}

/**
 * Collapsible accordion panel for managing per-culture portal cover vignettes inside `/admin`.
 */
export class PortalCoversPanel {
  public readonly element: HTMLElement;
  private readonly gridEl: HTMLElement;
  private readonly onUploadCover: (roomId: RoomId, file: File) => void;
  private expanded = false;
  private readonly syncToggle: () => void;

  constructor(options: PortalCoversPanelOptions) {
    this.onUploadCover = options.onUploadCover;

    const section = document.createElement("div");
    section.className = ADMIN_UI_CLASSES.PORTAL_COVERS_SECTION;
    section.setAttribute("data-portal-covers-section", "true");

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = ADMIN_UI_CLASSES.PORTAL_COVERS_TOGGLE;
    toggleBtn.setAttribute("data-action", "toggle-portal-covers");
    toggleBtn.setAttribute("aria-controls", "cv-portal-covers-body");

    const toggleText = document.createElement("div");
    toggleText.className = ADMIN_UI_CLASSES.PORTAL_COVERS_TOGGLE_TEXT;

    const heading = document.createElement("h3");
    heading.className = ADMIN_UI_CLASSES.LIST_CONTEXT_TITLE;
    heading.textContent = ADMIN_UI_TEXT.PORTAL_COVERS_TITLE;

    const subtitle = document.createElement("span");
    subtitle.className = ADMIN_UI_CLASSES.MEDIA_FIELD_HINT;
    subtitle.textContent = ADMIN_UI_TEXT.PORTAL_COVERS_SUBTITLE;

    toggleText.append(heading, subtitle);

    const toggleMeta = document.createElement("span");
    toggleMeta.className = ADMIN_UI_CLASSES.PORTAL_COVERS_TOGGLE_META;

    const actionLabel = document.createElement("span");
    toggleMeta.append(actionLabel, createPortalChevronSvg());

    toggleBtn.append(toggleText, toggleMeta);

    const body = document.createElement("div");
    body.id = "cv-portal-covers-body";
    body.className = ADMIN_UI_CLASSES.PORTAL_COVERS_BODY;
    body.setAttribute("data-portal-covers-body", "true");

    const grid = document.createElement("div");
    grid.className = ADMIN_UI_CLASSES.PORTAL_COVERS_GRID;
    body.appendChild(grid);

    this.syncToggle = () => {
      toggleBtn.setAttribute("aria-expanded", String(this.expanded));
      actionLabel.textContent = this.expanded
        ? ADMIN_UI_TEXT.PORTAL_COVERS_HIDE_BTN
        : ADMIN_UI_TEXT.PORTAL_COVERS_SHOW_BTN;
      body.hidden = !this.expanded;
    };
    this.syncToggle();

    toggleBtn.addEventListener("click", () => {
      this.expanded = !this.expanded;
      this.syncToggle();
    });

    section.append(toggleBtn, body);

    this.element = section;
    this.gridEl = grid;
  }

  public render(
    portalCovers: readonly AdminPortalCoverRecord[],
    isUploading: boolean,
    isLoading = false,
  ): void {
    const coverByRoom = new Map(portalCovers.map((c) => [c.roomId, c]));
    const slots = CULTURE_ROOM_IDS.map((roomId) => {
      const slot = document.createElement("div");
      slot.className = ADMIN_UI_CLASSES.PORTAL_COVER_CARD;
      slot.setAttribute("data-portal-room", roomId);

      const cultureName =
        CULTURE_PORTAL_TITLES[roomId as CultureRoomId] ?? ROOM_TITLES[roomId];

      const label = document.createElement("span");
      label.className = ADMIN_UI_CLASSES.MEDIA_FIELD_LABEL;
      label.textContent = cultureName;

      const existing = coverByRoom.get(roomId);
      const actionLabel = existing
        ? ADMIN_UI_TEXT.PORTAL_COVER_REPLACE_BTN
        : ADMIN_UI_TEXT.PORTAL_COVER_UPLOAD_BTN;

      const fileInput = document.createElement("input");
      fileInput.type = "file";
      fileInput.id = `cv-portal-cover-file-${roomId.toLowerCase()}`;
      fileInput.accept = "image/jpeg,image/png,image/webp";
      fileInput.className = ADMIN_UI_CLASSES.FILE_PICKER_INPUT;
      fileInput.disabled = isUploading || isLoading;
      fileInput.setAttribute("data-portal-cover-input", roomId);
      fileInput.addEventListener("change", () => {
        const file = fileInput.files?.[0];
        if (!file) {
          return;
        }
        this.onUploadCover(roomId, file);
        fileInput.value = "";
      });

      const previewBtn = document.createElement("button");
      previewBtn.type = "button";
      previewBtn.className = ADMIN_UI_CLASSES.PORTAL_COVER_PREVIEW;
      previewBtn.setAttribute("data-action", "select-portal-cover");
      previewBtn.setAttribute("aria-label", `${actionLabel} — ${cultureName}`);
      previewBtn.disabled = isUploading || isLoading;
      previewBtn.addEventListener("click", (event) => {
        event.preventDefault();
        fileInput.click();
      });

      const overlay = document.createElement("span");
      if (existing) {
        const img = document.createElement("img");
        img.src = existing.imageUrl;
        img.alt = cultureName;
        overlay.className = ADMIN_UI_CLASSES.PORTAL_COVER_OVERLAY;
        overlay.textContent = actionLabel;
        previewBtn.append(img, overlay);
      } else {
        overlay.className = `${ADMIN_UI_CLASSES.PORTAL_COVER_OVERLAY} ${ADMIN_UI_CLASSES.PORTAL_COVER_OVERLAY_EMPTY}`;
        overlay.textContent = isLoading
          ? ADMIN_UI_TEXT.MEDIA_LOADING
          : actionLabel;
        previewBtn.appendChild(overlay);
      }

      slot.append(label, fileInput, previewBtn);
      return slot;
    });

    this.gridEl.replaceChildren(...slots);
  }

  public reset(): void {
    this.expanded = false;
    this.syncToggle();
  }
}

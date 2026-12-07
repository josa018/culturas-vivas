---
name: Culturas Vivas — Telar de Cintura y Urdimbre Nocturna
description: Ceremonial obsidian and archival limestone design system for the Nayarit living-cultures WebXR virtual museum and curatorial workstation.
colors:
  marigold-cempasuchil: "#E5A933"
  marigold-cempasuchil-light: "#D97706"
  river-jade: "#1DA89D"
  river-jade-light: "#0F766E"
  cochineal-terracotta: "#D44A3A"
  cochineal-terracotta-light: "#DC2626"
  obsidian-loom: "#0B0F17"
  obsidian-card: "#141923"
  obsidian-elevated: "#1D2433"
  bone-parchment: "#F3EEE4"
  ash-linen: "#B8B1A5"
  limestone-archival: "#F8FAFC"
  limestone-card: "#FFFFFF"
  ink-charcoal: "#0F172A"
  ink-muted: "#475569"
typography:
  display:
    fontFamily: "'Bricolage Grotesque', system-ui, -apple-system, sans-serif"
    fontSize: "2.5rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "'Bricolage Grotesque', system-ui, -apple-system, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.015em"
  title:
    fontFamily: "'Bricolage Grotesque', system-ui, -apple-system, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  body:
    fontFamily: "'Atkinson Hyperlegible Next', system-ui, -apple-system, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: "'Atkinson Hyperlegible Next', system-ui, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "0.02em"
rounded:
  sm: "10px"
  md: "16px"
  lg: "20px"
  xl: "24px"
  pill: "9999px"
spacing:
  xs: "6px"
  sm: "10px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.marigold-cempasuchil}"
    textColor: "{colors.ink-charcoal}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "14px 24px"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.bone-parchment}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "12px 20px"
  card-nierika:
    backgroundColor: "{colors.obsidian-card}"
    textColor: "{colors.bone-parchment}"
    rounded: "{rounded.xl}"
    padding: "24px"
  card-admin-light:
    backgroundColor: "{colors.limestone-card}"
    textColor: "{colors.ink-charcoal}"
    rounded: "{rounded.md}"
    padding: "24px"
  input-field:
    backgroundColor: "{colors.obsidian-elevated}"
    textColor: "{colors.bone-parchment}"
    rounded: "{rounded.sm}"
    padding: "12px 14px"
---

# Design System: Culturas Vivas

## Overview

**Creative North Star: "Telar de Cintura y Urdimbre Nocturna"**

Culturas Vivas is a museum-grade WebXR portal and curatorial workstation dedicated to the living indigenous cultures of Nayarit (Wixárika, Naayeri, O'dam, and Meshikan), created for the Biblioteca Pública Central Estatal Solón Argüello. The visual language draws from backstrap-loom selvedge geometry, mineral pigments, and warm nocturnal obsidian surfaces so that visitors of all ages—from young children to older adults—can orient themselves effortlessly before entering 3D space.

Visitor-facing screens operate exclusively in ceremonial warm obsidian dark mode to eliminate harsh glare inside darkened VR headsets and preserve high legibility over institutional white-ink partner emblems. The desktop `/admin` workstation supports both Archival Limestone light mode and Ceremonial Obsidian dark mode, defaulting to the operator's system preference (`prefers-color-scheme`) with a warm dark fallback and a persistent header toggle. The system explicitly rejects both childish cartoon motifs and generic purple/neon SaaS templates.

**Key Characteristics:**
- Deep night grounds (`#0B0F17` / `#141923` / `#1D2433`) paired with mineral Nayarit accents (Marigold Cempasúchil, River Jade, Cochineal Terracotta).
- Multigenerational legibility anchored by self-hosted `Atkinson Hyperlegible Next` for body and UI copy and `Bricolage Grotesque` for expressive cultural display headings.
- Dual-mode `/admin` workstation switching cleanly between Archival Limestone (`#F5F2EC` / `#FFFFFF`) and Ceremonial Obsidian without leaking theme tokens onto visitor screens.
- Flow-contained woven *faja* decorative borders and full-border loom-selvedge cards with zero clipped corners or overlapping chrome.

## Colors

A mineral-pigment palette inspired by Wixárika yarn paintings and hand-loomed Nayarit textiles, calibrated for WCAG AA/AAA contrast across both dark museum displays and bright library workstations.

### Primary
- **Marigold Cempasúchil** (`#E5A933` dark / `#D97706` light): Primary call-to-action buttons, active mode emphasis, focused form borders, active tab indicators, and lit *Híkuri* survey flowers.

### Secondary
- **River Jade** (`#1DA89D` dark / `#0F766E` light): Secondary interactive controls, attendance chart bars, download actions, audio toggles, and positive telemetry badges.

### Tertiary
- **Cochineal Terracotta** (`#D44A3A` dark / `#B53527` light): Destructive actions, inline validation errors, offline status indicators, and irreversible confirmation prompts.

### Neutral
- **Obsidian Loom** (`#0B0F17`): Root canvas for all visitor screens and dark-mode `/admin` shell.
- **Obsidian Card** (`#141923`): Primary card container and modal surface in dark mode.
- **Obsidian Elevated** (`#1D2433`): Raised controls, form inputs, tooltips, and mode cards in dark mode.
- **Bone Parchment** (`#F3EEE4`): High-contrast primary typography on dark grounds.
- **Ash Linen** (`#B8B1A5`): Secondary descriptions, captions, and inactive metadata on dark grounds.
- **Archival Limestone** (`#F5F2EC`): Page canvas for `/admin` light mode.
- **Limestone Card** (`#FFFFFF`): Elevated card and table surface for `/admin` light mode.
- **Charcoal Ink** (`#1A1815`): Primary text on light grounds and dark-mode primary button labels.
- **Muted Ink** (`#5A544B`): Secondary text and axis labels in `/admin` light mode.

### Named Rules
**The Zero Neon Purple Rule.** Never introduce generic lilac/violet (`#D0BCFF`) or glowing chromatic halos on dark surfaces. All highlights come strictly from mineral Marigold, River Jade, and Cochineal pigments.

**The Visitor Nocturnal Lock Rule.** Visitor screens (`Splash`, `Welcome`, `Tutorial`, `Experience` overlays, `Exit`, `Survey`) remain locked to warm obsidian dark mode regardless of the `/admin` theme toggle.

## Typography

**Display Font:** `Bricolage Grotesque` (with `system-ui, -apple-system, sans-serif` fallback), self-hosted as local `.woff2` variable fonts under `public/fonts/`.
**Body Font:** `Atkinson Hyperlegible Next` (with `system-ui, -apple-system, sans-serif` fallback), self-hosted as local `.woff2` variable fonts under `public/fonts/`.

**Character:** Expressive cultural warmth in headlines paired with clinical letterform disambiguation (`1/I/l`, `0/O`, generous open apertures) so children and older adults read instructions without strain.

### Hierarchy
- **Display** (700, `clamp(2rem, 5.5vw, 3rem)`, line-height `1.1`): Splash title and primary hero statements.
- **Headline** (700, `1.5rem`, line-height `1.2`): Screen titles (`Welcome`, `Tutorial`, `Survey`, `Admin Login`) and major dashboard headings.
- **Title** (700, `1.125rem`, line-height `1.3`): Mode cards, step headings, and admin widget headers.
- **Body** (400, `1rem` / `16px` minimum, line-height `1.5`): All instructional copy, descriptions, and form inputs (`max-width` constrained to ~65ch in cards).
- **Label** (600, `0.875rem` / `14px` minimum, letter-spacing `0.02em`): Credits, badges, KPI labels, and form captions; tabular numerals (`font-variant-numeric: tabular-nums`) on all counters and KPI values.

### Named Rules
**The Multigenerational Floor Rule.** Body copy never drops below `16px` and secondary credits/metadata never drop below `14px` on visitor screens. Viewport pinch-zoom is never disabled (`user-scalable=no` is forbidden).

## Layout

Visitor screens use a single-column centered card shell (`max-width: 520px` on Welcome/Tutorial/Survey, `1440px` institutional footer ceiling on Splash) framed by flow-contained top and bottom *faja* bands (`flex: 0 0 auto`) with safe vertical scroll centering (`margin-block: auto`) so tall content on `360x640` mobile screens scrolls cleanly without clipping the top or overlapping the bottom *faja*.

The `/admin` workstation uses a responsive PC-first grid (`max-width: 1440px`, 2-column telemetry layout on `>= 1024px` pairing the live visitor card, 3-metric KPI summary strip, and attendance chart on the left with the paginated surveys table on the right). Mobile breakpoints (`<= 640px`) collapse grids cleanly to a single column.

In 2D touch exploration, the app enforces a hybrid landscape posture: best-effort fullscreen + `screen.orientation.lock("landscape")` on supported mobile browsers, backed by a full-viewport Portrait Guard overlay with a clear `"Salir"` escape button whenever a touch viewport is held vertically.

## Elevation & Depth

Depth is communicated primarily through tonal surface stepping (`#0B0F17` -> `#141923` -> `#1D2433` in dark mode; `#F5F2EC` -> `#FFFFFF` in light mode) and subtle hairline borders (`1px solid var(--md-sys-color-outline-variant)`). Neutral ambient shadows are reserved for modals, floating toasts, and dropdown action menus.

### Shadow Vocabulary
- **Modal Elevation** (`box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45)` dark / `0 8px 24px rgba(26, 24, 21, 0.08)` light): Dialogs, login modal, and floating toast notifications.
- **Floating Control** (`box-shadow: 0 8px 24px rgba(0, 0, 0, 0.36)`): Elevated HUD overlays and action menus.

### Named Rules
**The Neutral Shadow Rule.** Shadows are strictly neutral black or charcoal ink—never colored blurred glows.

## Shapes

Corners follow a calm geometric progression: `10px` for inputs and compact badges, `16px` for admin cards and mode tiles, `20px`–`24px` for visitor *Nierika* dialogs, and `9999px` pill geometry for primary and outline buttons. Decorative `clip-path` bevels on cards are forbidden because they slice borders and focus rings; instead, cards use crisp full borders and warm tinted fills.

## Components

### Buttons
- **Shape:** Full pill (`9999px`), minimum touch height `48px`–`50px` on visitor screens (`16px` font size).
- **Primary:** Marigold Cempasúchil fill (`#E5A933` dark / `#9E6B08` light) with high-contrast Charcoal Ink (`#1A1815`) or pure white (`#FFFFFF` light) text.
- **Hover / Focus:** `140ms` surface/brightness transition and `2px solid` Marigold `:focus-visible` ring with `2px` offset.
- **Secondary / Outline:** Transparent fill with `1.5px solid` subtle outline and Bone Parchment or Charcoal Ink text.

### Cards / Containers
- **Corner Style:** `24px` on visitor *Nierika* cards; `16px` on `/admin` workstation cards and KPI tiles.
- **Background:** Obsidian Card (`#141923`) in dark mode; Limestone Card (`#FFFFFF`) in `/admin` light mode.
- **Border:** `1px solid` hairline outline; mode cards use full-perimeter tinted borders rather than asymmetric left-stripe accents.
- **Internal Padding:** `20px`–`24px` depending on viewport density.

### Inputs / Fields
- **Style:** `10px` radius, `1px solid` hairline border, `12px 14px` padding, Obsidian Elevated (`#1D2433`) or Limestone (`#FFFFFF`) fill.
- **Focus:** `1.5px` Marigold border shift with `2px` focus ring.
- **Error:** Cochineal Terracotta border and inline helper text inside the `<form>` or card drawer.

### Navigation
- **Admin Header & Tabs:** Single horizontal top bar displaying the Culturas Vivas brand, operator identity badge (username + localized role), light/dark theme toggle button, optional `"Ver recorrido"` return link, and `"Cerrar sesión"` button, followed by a `role="tablist"` strip with active bottom indicator bar.

### Signature Components
- **Híkuri Survey Rating:** Five accessible `role="radio"` flower buttons transitioning from muted low-opacity unlit outlines to full-color lit flowers with a live verbal Spanish rating readout (`"Muy mala"` through `"Excelente"`) and a two-phase `"¡Gracias por tu visita!"` confirmation state.
- **Hybrid Portrait Guard:** Full-screen obsidian orientation overlay with bespoke phone-rotation SVG illustration and immediate `"Salir"` escape control for 2D touch sessions held in portrait orientation.

## Do's and Don'ts

### Do:
- **Do** keep `Modo ligero` positioned above the VR and 2D mode buttons on the Welcome screen so visitors on older phones notice it before entering.
- **Do** route both VR and 2D selections through the mode-parameterized prep screen (`ScreenId.TUTORIAL`) so visitors can configure audio and read clear posture guidance.
- **Do** scope `[data-admin-theme="light"]` strictly to `/admin` containers so visitor screens stay in warm obsidian dark mode.
- **Do** use self-hosted `.woff2` fonts under `public/fonts/` so library kiosks work cleanly without external font CDNs.

### Don't:
- **Don't** alter partner logo files or developer credit names/links on the Splash screen.
- **Don't** use `#D0BCFF`, neon purple accents, or colored blurred `box-shadow` glows on dark surfaces.
- **Don't** apply `clip-path` polygon cuts to cards or dialogs, or position decorative *faja* borders absolutely over scrollable content.
- **Don't** block pinch-to-zoom (`user-scalable=no`) or drop visitor body text below `16px`.

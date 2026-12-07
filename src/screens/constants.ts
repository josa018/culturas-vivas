export const CULTURAL_ASSETS = {
  LOGO: "/assets/branding/culturas-vivas-logo.svg",
  LOGO_LIGHT: "/assets/branding/culturas-vivas-logo-light.svg",
  TSIKURI_MANDALA: "/assets/branding/culturas-vivas-logo.svg",
  FAJA_BORDER_PATTERN: "/assets/branding/faja_wixarika_pattern.svg",
  TEXTILE_WARP_GRID: "/assets/backgrounds/textile-warp-grid.svg",
  MODE_VR_ICON: "/assets/icons/mode-vr-cardboard.svg",
  MODE_TOUCH_ICON: "/assets/icons/mode-touch-gyro.svg",
  HIKURI_FLOWER_ICON: "/assets/icons/hikuri-flower-rating.svg",
  TUTORIAL_VR_ICON: "/assets/icons/tutorial-vr-insert.svg",
  TUTORIAL_TOUCH_ICON: "/assets/icons/tutorial-touch-landscape.svg",
  PORTRAIT_ROTATE_ICON: "/assets/icons/portrait-rotate-phone.svg",
} as const;

export function syncCulturalAssetsToCSS(): void {
  if (typeof document === "undefined" || !document.documentElement) {
    return;
  }
  const root = document.documentElement;
  for (const [key, path] of Object.entries(CULTURAL_ASSETS)) {
    const cssVarName = `--cv-asset-${key.toLowerCase().replace(/_/g, "-")}`;
    root.style.setProperty(cssVarName, `url("${path}")`);
  }
  root.style.setProperty(
    "--cv-asset-faja-pattern",
    `url("${CULTURAL_ASSETS.FAJA_BORDER_PATTERN}")`,
  );
}

if (typeof document !== "undefined") {
  syncCulturalAssetsToCSS();
}

export const UI_CLASSES = {
  SCREEN_CONTAINER: "cv-screen",
  SCREEN_ACTIVE: "cv-screen--active",
  SCREEN_HIDDEN: "cv-screen--hidden",
  SCENE_ACTIVE: "cv-scene--active",
  BUTTON_PRIMARY: "cv-btn cv-btn--primary",
  BUTTON_SECONDARY: "cv-btn cv-btn--secondary",
  BUTTON_OUTLINE: "cv-btn cv-btn--outline",
  MODAL_BACKDROP: "cv-modal-backdrop",
  MODAL_CARD: "cv-modal-card",
  CARD: "cv-card",
  NIERIKA_CARD: "cv-nierika-card",
  NIERIKA_DIALOG: "cv-nierika-dialog",
  MODE_CARD: "cv-mode-card",
  MODE_CARD_VR: "cv-mode-card cv-mode-card--vr",
  MODE_CARD_TOUCH: "cv-mode-card cv-mode-card--touch",
  RATING_GROUP: "cv-rating-group",
  RATING_BUTTON: "cv-rating-btn",
  RATING_ACTIVE: "cv-rating-btn--active",
  SPLASH_SHELL: "cv-splash-shell",
  SPLASH_HERO: "cv-splash-hero",
  SPLASH_HEADER_GROUP: "cv-splash-header-group",
  SPLASH_ACTION_SLOT: "cv-splash-action-slot",
  SPLASH_FOOTER: "cv-splash-footer",
  SPLASH_PARTNERS: "cv-splash-partners",
  SPLASH_PARTNER_LOGO: "cv-splash-partner-logo",
  SPLASH_PARTNER_EMBLEM: "cv-splash-partner-logo--emblem",
  SPLASH_CREDITS: "cv-splash-credits",
  SPLASH_CREDITS_LABEL: "cv-splash-credits-label",
  SPLASH_CREDITS_LIST: "cv-splash-credits-list",
  SPLASH_CREDITS_ITEM: "cv-splash-credits-item",
  SPLASH_CREDITS_LINK: "cv-splash-credits-link",
  TUTORIAL_HEADER: "cv-tutorial-header",
  TUTORIAL_BACK_BTN: "cv-tutorial-back-btn",
  TUTORIAL_SOUND_SECTION: "cv-tutorial-sound-section",
  TUTORIAL_SOUND_HEADER: "cv-tutorial-sound-header",
  TUTORIAL_SOUND_TEXT: "cv-tutorial-sound-text",
  TUTORIAL_SOUND_HINT: "cv-tutorial-sound-hint",
  TUTORIAL_SOUND_SEGMENTED: "cv-tutorial-sound-segmented",
  TUTORIAL_SOUND_OPTION: "cv-tutorial-sound-option",
  TUTORIAL_SOUND_OPTION_ACTIVE: "cv-tutorial-sound-option--active",
  TUTORIAL_SOUND_OPTION_ON_ACTIVE: "cv-tutorial-sound-option--on-active",
  PERF_SWITCH_ROW: "cv-perf-switch-row",
  PERF_SWITCH_ROW_ACTIVE: "cv-perf-switch-row--active",
  PERF_SWITCH_INFO: "cv-perf-switch-info",
  PERF_SWITCH_TITLE: "cv-perf-switch__title",
  PERF_SWITCH_DESC: "cv-perf-switch__desc",
  PERF_SWITCH_CONTROL: "cv-perf-switch",
  PERF_SWITCH_ACTIVE: "cv-perf-switch--active",
  PERF_SWITCH_TRACK: "cv-perf-switch__track",
  PERF_SWITCH_THUMB: "cv-perf-switch__thumb",
  HUD_TOPBAR: "cv-hud-topbar",
  HUD_TOPBAR_HIDDEN: "cv-hud-topbar--hidden",
  HUD_TOPBAR_ACTIONS: "cv-hud-topbar-actions",
  HUD_EXIT_BTN: "cv-hud-exit-btn",
  HUD_SETTINGS_BTN: "cv-hud-settings-btn",
  SETTINGS_MODAL_BACKDROP: "cv-settings-modal-backdrop",
  SETTINGS_MODAL_CARD: "cv-settings-modal-card",
  SETTINGS_MODAL_HEADER: "cv-settings-modal-header",
  SETTINGS_MODAL_CLOSE_BTN: "cv-settings-modal-close",
  SETTINGS_SOUND_BTN: "cv-settings-sound-btn",
  SETTINGS_SOUND_BTN_ACTIVE: "cv-settings-sound-btn--active",
  SETTINGS_VOLUME_GROUP: "cv-settings-volume-group",
  SETTINGS_VOLUME_HEADER: "cv-settings-volume-header",
  SETTINGS_VOLUME_VALUE: "cv-settings-volume-value",
  VOLUME_BARS_ROW: "cv-volume-bars-row",
  VOLUME_BARS_TRACK: "cv-volume-bars",
  VOLUME_BAR_BTN: "cv-volume-bar",
  VOLUME_BAR_ACTIVE: "cv-volume-bar--active",
  VOLUME_STEP_BTN: "cv-volume-step-btn",
  PERF_CONFIRM_BACKDROP: "cv-perf-confirm-backdrop",
  PERF_CONFIRM_CARD: "cv-perf-confirm-card",
  PERF_CONFIRM_TEXT: "cv-perf-confirm-text",
  PERF_CONFIRM_ACTIONS: "cv-perf-confirm-actions",
  PORTRAIT_GUARD_BACKDROP: "cv-portrait-guard",
  PORTRAIT_GUARD_CARD: "cv-portrait-guard__card",
  PORTRAIT_GUARD_ICON: "cv-portrait-guard__icon",
  PORTRAIT_GUARD_TITLE: "cv-portrait-guard__title",
  PORTRAIT_GUARD_DESC: "cv-portrait-guard__desc",
  PORTRAIT_GUARD_EXIT_BTN: "cv-portrait-guard__exit-btn",
  CARDBOARD_OVERLAY: "cv-cardboard-overlay",
  CARDBOARD_DIVIDER: "cv-cardboard-divider",
  CARDBOARD_EXIT_BTN: "cv-cardboard-exit-btn",
  MOTION_ALERT_BOX: "cv-motion-alert",
  MOTION_ALERT_TEXT: "cv-motion-alert__text",
  MOTION_ALERT_ACTION: "cv-motion-alert__action",
  OFFLINE_PREP_PANEL: "cv-offline-prep",
  OFFLINE_PREP_TITLE: "cv-offline-prep__title",
  OFFLINE_PREP_DESC: "cv-offline-prep__desc",
  OFFLINE_PREP_STATUS: "cv-offline-prep__status",
  OFFLINE_PREP_PROGRESS_TRACK: "cv-offline-prep__progress-track",
  OFFLINE_PREP_PROGRESS_BAR: "cv-offline-prep__progress-bar",
  OFFLINE_PREP_ACTIONS: "cv-offline-prep__actions",
  SURVEY_RATING_LABEL: "cv-survey-rating-label",
  SURVEY_FORM_BODY: "cv-survey-form-body",
  SURVEY_THANK_YOU: "cv-survey-thank-you",
  SURVEY_THANK_YOU_ICON: "cv-survey-thank-you__icon",
} as const;

export type PartnerLogoVariant = "wide" | "horizontal" | "emblem";

export interface PartnerLogoAsset {
  readonly id: string;
  readonly src: string;
  readonly alt: string;
  readonly variant: PartnerLogoVariant;
}

export const PARTNER_LOGOS: readonly PartnerLogoAsset[] = [
  {
    id: "cecan-nayarit",
    src: "/assets/partners/cecan-nayarit-horizontal-white.webp",
    alt: "Consejo Estatal para la Cultura y las Artes de Nayarit",
    variant: "wide",
  },
  {
    id: "solon-arguello",
    src: "/assets/partners/solon-arguello-horizontal-white.webp",
    alt: "Biblioteca Pública Central Estatal Solón Argüello",
    variant: "horizontal",
  },
  {
    id: "ittepic",
    src: "/assets/partners/ittepic-emblem.webp",
    alt: "Instituto Tecnológico de Tepic",
    variant: "emblem",
  },
] as const;

export const SPLASH_TIMING = {
  SCENE_LOADED_TIMEOUT_MS: 3000,
  POST_LOAD_REVEAL_DELAY_MS: 1400,
} as const;

export type SplashDeveloperContact =
  | {
      readonly kind: "linkedin";
      readonly url: string;
    }
  | {
      readonly kind: "email";
      readonly address: string;
    };

export interface SplashDeveloperEntry {
  readonly id: string;
  readonly name: string;
  readonly contact: SplashDeveloperContact;
}

export interface DeveloperContactPresentation {
  readonly kind: SplashDeveloperContact["kind"];
  readonly href: string;
  readonly ariaLabel: string;
  readonly isExternal: boolean;
}

const MAILTO_URI_PREFIX = "mailto:";

export const SPLASH_DEVELOPERS: readonly SplashDeveloperEntry[] = [
  {
    id: "jose-alfredo-camarena",
    name: "José Alfredo Camarena Martínez",
    contact: {
      kind: "linkedin",
      url: "https://www.linkedin.com/in/alfredo-camarena-mtz",
    },
  },
  {
    id: "rodolfo-humberto-covarrubias",
    name: "Rodolfo Humberto Covarrubias García",
    contact: {
      kind: "email",
      address: "Humberto03covarrubias@gmail.com",
    },
  },
  {
    id: "saul-miguel-gonzalez",
    name: "Saúl Miguel González Ayala",
    contact: {
      kind: "email",
      address: "saulsmga19@gmail.com",
    },
  },
  {
    id: "nelly-esmeralda-gonzalez",
    name: "Nelly Esmeralda González Nonato",
    contact: {
      kind: "email",
      address: "nellyglezno@gmail.com",
    },
  },
  {
    id: "josadet-perez-guerra",
    name: "Josadet Pérez Guerra",
    contact: {
      kind: "email",
      address: "josadet27@gmail.com",
    },
  },
] as const;

export const UI_TEXT = {
  SPLASH_TITLE: "Culturas Vivas",
  SPLASH_TAGLINE: "El latido de nuestras raíces",
  SPLASH_LOADING: "Cargando entorno interactivo...",
  SPLASH_CREDITS_LABEL: "Desarrolladores",
  SPLASH_CONTACT_LINKEDIN_LABEL: "LinkedIn",
  SPLASH_CONTACT_EMAIL_LABEL: "Correo",
  SPLASH_BTN_ENTER: "Entrar",

  WELCOME_HERO: "¡Bienvenido!",
  WELCOME_SUBTITLE: "Elige cómo deseas recorrer las salas culturales.",
  WELCOME_BTN_VR: "Visor VR",
  WELCOME_ICON_ALT_VR: "Visor VR",
  WELCOME_VR_BADGE: "Recomendado",
  WELCOME_VR_DESC: "Colócate los lentes para explorar en 3D",
  WELCOME_TOUCH_TITLE: "Sin Visor",
  WELCOME_ICON_ALT_TOUCH: "Modo Táctil",
  WELCOME_TOUCH_DESC: "Gira tu pantalla con el dedo o moviendo tu teléfono",

  TUTORIAL_TITLE: "Instrucciones",
  TUTORIAL_2D_TITLE: "Antes de empezar",
  TUTORIAL_ILLUSTRATION_VR_ALT:
    "Esquema de colocación horizontal del teléfono dentro del visor VR",
  TUTORIAL_ILLUSTRATION_2D_ALT:
    "Esquema para girar el teléfono a posición horizontal",
  TUTORIAL_STEP_1:
    'Presiona el botón "Comenzar" y acepta los permisos si es la primera vez que accedes.',
  TUTORIAL_STEP_2: "Gira tu dispositivo a posición horizontal.",
  TUTORIAL_STEP_3:
    "Introduce el smartphone al visor. Aparecerá una línea blanca que debe quedar abajo y ajustada al centro del visor.",
  TUTORIAL_STEP_4: "Cierra la bandeja y colócate el visor.",
  TUTORIAL_2D_STEP_1:
    "Gira tu teléfono en posición horizontal para disfrutar el recorrido.",
  TUTORIAL_BTN_START: "Comenzar",
  TUTORIAL_BTN_BACK_ARIA: "Volver a selección de modo",
  TUTORIAL_SOUND_TITLE: "Sonido de la experiencia",
  TUTORIAL_SOUND_HINT: "Recomendado si cuentas con audífonos",
  TUTORIAL_SOUND_OFF: "Sin sonido",
  TUTORIAL_SOUND_ON: "Con sonido",
  PERFORMANCE_MODE_TITLE: "Modo ligero",
  PERFORMANCE_MODE_HINT:
    "Reduce detalles visuales para una mejor experiencia en dispositivos menos potentes",
  PERF_CONFIRM_ACTIVATE_TITLE: "¿Activar Modo ligero?",
  PERF_CONFIRM_DEACTIVATE_TITLE: "¿Desactivar Modo ligero?",
  PERF_CONFIRM_BODY:
    "Se recargará la sala actual para aplicar los ajustes gráficos. La pantalla se oscurecerá unos segundos y conservarás tu sala.",
  PERF_CONFIRM_BTN: "Aplicar y recargar",
  PERF_CANCEL_BTN: "Cancelar",

  EXPERIENCE_EXIT_HUD: "Salir de la experiencia",
  PORTRAIT_GUARD_TITLE: "Gira tu teléfono a posición horizontal",
  PORTRAIT_GUARD_DESC:
    "El recorrido requiere pantalla horizontal para ver las salas y usar los botones con comodidad.",
  PORTRAIT_GUARD_VR_TITLE: "Gira tu teléfono en horizontal para el visor VR",
  PORTRAIT_GUARD_VR_DESC:
    "Coloca el teléfono en posición horizontal antes de insertarlo en el visor para ver el recorrido en estéreo.",
  PORTRAIT_GUARD_ICON_ALT: "Ilustración para girar el teléfono en horizontal",
  PORTRAIT_GUARD_EXIT_BTN: "Salir",
  CARDBOARD_EXIT_ARIA: "Salir del modo VR",
  MOTION_PERMISSION_DENIED_DESC:
    "No se concedió permiso al giroscopio. Recarga la página para intentarlo de nuevo o continúa en modo táctil.",
  MOTION_PERMISSION_INSECURE_DESC:
    "El modo VR en este dispositivo requiere conexión segura (HTTPS). Puedes continuar en modo táctil.",
  EXPERIENCE_SETTINGS_BTN: "Ajustes",
  EXPERIENCE_SETTINGS_BTN_ARIA: "Abrir ajustes",
  SETTINGS_MODAL_TITLE: "Ajustes",
  SETTINGS_MODAL_CLOSE_ARIA: "Cerrar ajustes",
  SETTINGS_MODAL_CLOSE_GLYPH: "✕",
  EXPERIENCE_SOUND_MUSIC: "Música",
  EXPERIENCE_SOUND_EFFECTS: "Efectos",
  SETTINGS_SOUND_ON_LABEL: "Sonido: Activado",
  SETTINGS_SOUND_OFF_LABEL: "Sonido: Desactivado",
  EXPERIENCE_SOUND_PERCENT_SUFFIX: "%",
  SETTINGS_VOLUME_DECREASE: "−",
  SETTINGS_VOLUME_INCREASE: "+",
  SETTINGS_OFFLINE_TITLE: "Modo sin conexión (Biblioteca)",
  SETTINGS_OFFLINE_DESC:
    "Descarga las fotos, audios y videos de todas las salas en este dispositivo para usar el museo sin internet.",
  SETTINGS_OFFLINE_BTN_PREPARE: "Preparar para uso sin conexión",
  SETTINGS_OFFLINE_BTN_CANCEL: "Cancelar",
  SETTINGS_OFFLINE_BTN_CLEAR: "Limpiar caché",
  SETTINGS_OFFLINE_STATUS_IDLE: "Sin contenido multimedia descargado.",
  SETTINGS_OFFLINE_STATUS_SYNCING_PREFIX: "Descargando multimedia:",
  SETTINGS_OFFLINE_STATUS_READY: "Dispositivo listo para uso sin conexión.",
  SETTINGS_OFFLINE_STATUS_CANCELLED: "Descarga cancelada.",
  SETTINGS_OFFLINE_STATUS_ERROR: "No se pudo completar la descarga.",
  SETTINGS_OFFLINE_STATUS_QUOTA:
    "Espacio insuficiente en el dispositivo para guardar todo el contenido.",

  EXIT_MODAL_TITLE: "¿Deseas salir?",
  EXIT_MODAL_SUBTITLE:
    "Puedes continuar donde te quedaste, cambiar de modo o finalizar tu visita.",
  EXIT_MODAL_BTN_RESUME: "Regresar a la experiencia",
  EXIT_MODAL_BTN_SWITCH_TOUCH: "Cambiar a modo táctil",
  EXIT_MODAL_BTN_SWITCH_VR: "Cambiar a modo VR",
  EXIT_MODAL_BTN_CONFIRM: "Finalizar Experiencia",

  SURVEY_TITLE: "Encuesta de Satisfacción",
  SURVEY_QUESTION_RATING: "¿Cómo calificarías tu experiencia?",
  SURVEY_ICON_ALT_FLOWER: "Híkuri",
  SURVEY_RATING_LABELS: {
    1: "Muy mala",
    2: "Regular",
    3: "Buena",
    4: "Muy buena",
    5: "Excelente",
  } as const,
  SURVEY_QUESTION_FEEDBACK: "Comentarios o sugerencias (opcional):",
  SURVEY_FEEDBACK_PLACEHOLDER: "Escribe tu opinión aquí...",
  SURVEY_BTN_SUBMIT: "Enviar Encuesta",
  SURVEY_BTN_SKIP: "Omitir",
  SURVEY_THANK_YOU_TITLE: "¡Gracias por tu visita!",
  SURVEY_THANK_YOU_BODY:
    "Tu opinión nos ayuda a seguir compartiendo el patrimonio vivo de Nayarit.",
  SURVEY_THANK_YOU_BTN: "Volver al inicio",
} as const;

export const SCREEN_TEXTS = UI_TEXT;

/**
 * Maps a typed developer contact entry into pure presentation fields for anchor rendering.
 */
export function buildDeveloperContactPresentation(
  entry: SplashDeveloperEntry,
): DeveloperContactPresentation {
  if (entry.contact.kind === "linkedin") {
    return {
      kind: "linkedin",
      href: entry.contact.url,
      ariaLabel: `${entry.name} - ${UI_TEXT.SPLASH_CONTACT_LINKEDIN_LABEL}`,
      isExternal: true,
    };
  }

  return {
    kind: "email",
    href: `${MAILTO_URI_PREFIX}${entry.contact.address}`,
    ariaLabel: `${entry.name} - ${UI_TEXT.SPLASH_CONTACT_EMAIL_LABEL} (${entry.contact.address})`,
    isExternal: false,
  };
}

/**
 * Formats the accessible Spanish aria-label for a survey rating option.
 */
export function formatSurveyRatingAriaLabel(
  rating: number,
  maxRating: number,
): string {
  return `${rating} de ${maxRating} flores sagradas`;
}

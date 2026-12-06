import type { StorageAdapter } from "../navigation/index";
import { ADMIN_THEME_CONSTANTS } from "./constants";

export type AdminTheme = "light" | "dark";
export type AdminThemeListener = (theme: AdminTheme) => void;

export interface SystemColorSchemeProvider {
  prefersDark(): boolean | null;
}

function createDefaultStorage(): StorageAdapter {
  return {
    getItem(key: string): string | null {
      try {
        return typeof localStorage !== "undefined"
          ? localStorage.getItem(key)
          : null;
      } catch {
        return null;
      }
    },
    setItem(key: string, value: string): void {
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(key, value);
        }
      } catch {
        // Ignore storage quota or private browsing errors
      }
    },
    removeItem(key: string): void {
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.removeItem(key);
        }
      } catch {
        // Ignore storage errors
      }
    },
  };
}

function createBrowserSystemColorSchemeProvider(): SystemColorSchemeProvider {
  return {
    prefersDark(): boolean | null {
      if (
        typeof window === "undefined" ||
        typeof window.matchMedia !== "function"
      ) {
        return null;
      }
      if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
        return true;
      }
      if (window.matchMedia("(prefers-color-scheme: light)").matches) {
        return false;
      }
      return null;
    },
  };
}

function isValidTheme(value: string | null): value is AdminTheme {
  return value === "light" || value === "dark";
}

/**
 * Composed workstation theme store scoped strictly to `/admin`.
 * Resolves persisted override -> system `prefers-color-scheme` -> `"dark"` fallback.
 */
export class AdminThemeStore {
  private readonly storage: StorageAdapter;
  private readonly systemScheme: SystemColorSchemeProvider;
  private readonly listeners = new Set<AdminThemeListener>();
  private theme: AdminTheme;

  constructor(
    storage: StorageAdapter = createDefaultStorage(),
    systemScheme: SystemColorSchemeProvider = createBrowserSystemColorSchemeProvider(),
  ) {
    this.storage = storage;
    this.systemScheme = systemScheme;
    this.theme = this.resolveInitialTheme();
  }

  public getTheme(): AdminTheme {
    return this.theme;
  }

  public setTheme(nextTheme: AdminTheme): void {
    if (this.theme === nextTheme) {
      this.storage.setItem(ADMIN_THEME_CONSTANTS.STORAGE_KEY, nextTheme);
      return;
    }
    this.theme = nextTheme;
    this.storage.setItem(ADMIN_THEME_CONSTANTS.STORAGE_KEY, nextTheme);
    for (const listener of this.listeners) {
      listener(this.theme);
    }
  }

  public toggleTheme(): AdminTheme {
    const next: AdminTheme = this.theme === "dark" ? "light" : "dark";
    this.setTheme(next);
    return next;
  }

  public subscribe(listener: AdminThemeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private resolveInitialTheme(): AdminTheme {
    const stored = this.storage.getItem(ADMIN_THEME_CONSTANTS.STORAGE_KEY);
    if (isValidTheme(stored)) {
      return stored;
    }
    const prefersDark = this.systemScheme.prefersDark();
    if (prefersDark === true) {
      return "dark";
    }
    if (prefersDark === false) {
      return "light";
    }
    return ADMIN_THEME_CONSTANTS.FALLBACK_THEME;
  }
}

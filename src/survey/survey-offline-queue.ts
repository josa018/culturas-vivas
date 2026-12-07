import type { SessionStorageAdapter } from "../session/visitor-session-manager";
import { SURVEY_OFFLINE_QUEUE_TOKENS } from "./constants";
import type { SurveySubmissionPayload } from "./survey-submission-service";

function isValidQueuedPayload(
  value: unknown,
): value is SurveySubmissionPayload {
  if (!value || typeof value !== "object") {
    return false;
  }
  const entry = value as Partial<SurveySubmissionPayload>;
  return (
    typeof entry.sessionId === "string" &&
    entry.sessionId.length > 0 &&
    typeof entry.rating === "number" &&
    Number.isInteger(entry.rating)
  );
}

/**
 * Browser localStorage adapter with safe in-memory fallback when localStorage is unavailable.
 */
export function createBrowserLocalStorageAdapter(): SessionStorageAdapter {
  const memoryFallback = new Map<string, string>();
  return {
    getItem(key: string): string | null {
      try {
        if (typeof localStorage !== "undefined") {
          return localStorage.getItem(key);
        }
      } catch {
        // Fallback to memory storage when blocked
      }
      return memoryFallback.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(key, value);
          return;
        }
      } catch {
        // Fallback to memory storage when blocked
      }
      memoryFallback.set(key, value);
    },
    removeItem(key: string): void {
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.removeItem(key);
          return;
        }
      } catch {
        // Fallback to memory storage when blocked
      }
      memoryFallback.delete(key);
    },
  };
}

/**
 * Bounded, sessionId-deduplicated offline queue for visitor survey submissions.
 */
export class SurveyOfflineQueue {
  private readonly storage: SessionStorageAdapter;
  private readonly storageKey: string;
  private readonly maxEntries: number;

  constructor(
    storage: SessionStorageAdapter = createBrowserLocalStorageAdapter(),
    storageKey: string = SURVEY_OFFLINE_QUEUE_TOKENS.STORAGE_KEY,
    maxEntries: number = SURVEY_OFFLINE_QUEUE_TOKENS.MAX_ENTRIES,
  ) {
    this.storage = storage;
    this.storageKey = storageKey;
    this.maxEntries = Math.max(1, maxEntries);
  }

  public list(): SurveySubmissionPayload[] {
    const raw = this.storage.getItem(this.storageKey);
    if (!raw) {
      return [];
    }
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        return [];
      }
      return parsed.filter(isValidQueuedPayload);
    } catch {
      return [];
    }
  }

  public getCount(): number {
    return this.list().length;
  }

  public enqueue(payload: SurveySubmissionPayload): void {
    const current = this.list().filter(
      (entry) => entry.sessionId !== payload.sessionId,
    );
    current.push(payload);
    const bounded =
      current.length > this.maxEntries
        ? current.slice(current.length - this.maxEntries)
        : current;
    this.persist(bounded);
  }

  public removeBySessionId(sessionId: string): void {
    const remaining = this.list().filter(
      (entry) => entry.sessionId !== sessionId,
    );
    this.persist(remaining);
  }

  public clear(): void {
    this.storage.removeItem(this.storageKey);
  }

  private persist(entries: readonly SurveySubmissionPayload[]): void {
    if (entries.length === 0) {
      this.storage.removeItem(this.storageKey);
      return;
    }
    this.storage.setItem(this.storageKey, JSON.stringify(entries));
  }
}

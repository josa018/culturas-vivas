import { describe, expect, it } from "vitest";
import type { SessionStorageAdapter } from "../../src/session/visitor-session-manager";
import { SURVEY_OFFLINE_QUEUE_TOKENS } from "../../src/survey/constants";
import { SurveyOfflineQueue } from "../../src/survey/survey-offline-queue";

class InMemoryStorage implements SessionStorageAdapter {
  private readonly store = new Map<string, string>();
  public getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  public setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  public removeItem(key: string): void {
    this.store.delete(key);
  }
}

describe("SurveyOfflineQueue", () => {
  it("enqueues, deduplicates by sessionId, removes by sessionId, and clears", () => {
    const storage = new InMemoryStorage();
    const queue = new SurveyOfflineQueue(storage);

    expect(queue.getCount()).toBe(0);

    queue.enqueue({
      sessionId: "11111111-1111-4111-8111-111111111111",
      rating: 4,
      feedback: "Primera",
    });
    queue.enqueue({
      sessionId: "11111111-1111-4111-8111-111111111111",
      rating: 5,
      feedback: "Actualizada",
    });
    expect(queue.getCount()).toBe(1);
    expect(queue.list()[0]).toEqual({
      sessionId: "11111111-1111-4111-8111-111111111111",
      rating: 5,
      feedback: "Actualizada",
    });

    queue.removeBySessionId("11111111-1111-4111-8111-111111111111");
    expect(queue.getCount()).toBe(0);

    queue.enqueue({
      sessionId: "22222222-2222-4222-8222-222222222222",
      rating: 3,
    });
    queue.clear();
    expect(queue.getCount()).toBe(0);
  });

  it("caps stored entries at SURVEY_OFFLINE_QUEUE_TOKENS.MAX_ENTRIES (50) and handles corrupt JSON", () => {
    const storage = new InMemoryStorage();
    storage.setItem(SURVEY_OFFLINE_QUEUE_TOKENS.STORAGE_KEY, "{not-valid-json");
    const queue = new SurveyOfflineQueue(storage);
    expect(queue.list()).toEqual([]);

    for (let i = 0; i < SURVEY_OFFLINE_QUEUE_TOKENS.MAX_ENTRIES + 5; i += 1) {
      queue.enqueue({
        sessionId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
        rating: 5,
      });
    }
    expect(queue.getCount()).toBe(SURVEY_OFFLINE_QUEUE_TOKENS.MAX_ENTRIES);
  });
});

import type { LogStorage, PhoneLogSummary } from "../../src/apps/logs/public.ts";

/** Isolate stress data and Clear from the preview's persistent IndexedDB logs. */
export function previewLogStorage(): LogStorage {
  const now = Date.now();
  const entries = Array.from({ length: 999 }, (_, index): PhoneLogSummary => ({
    id: String(index),
    time: now - (1000 - index) * 1000,
    app: index % 2 ? "wechat" : "diary",
    level: index % 3 ? "info" : "error",
    message: `预览记录 ${index + 1}`,
    scope: "STE Phone",
  }));
  const details = new Map(entries.map(({ id, message }) => [id, message]));
  return {
    load: async () => ({ entries }),
    append: async ({ summary, content }) => {
      details.set(summary.id, content);
      return [];
    },
    getDetails: async (id) => details.get(id),
    clear: async () => {
      details.clear();
      return undefined;
    },
  };
}

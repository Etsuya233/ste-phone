import type { Person, Rules } from "./domain.ts";
import { defaultRules } from "./rules/index.ts";

export interface SavedSeatPlan {
  count: 3 | 4;
  ids: string[];
  human: number | null;
}

const SEAT_PREFIX = "ste-phone:poker:seat:";
const RULES_KEY = "ste-phone:poker:rules";

function getStorage(): Storage | undefined {
  try {
    return typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : undefined;
  } catch {
    return undefined;
  }
}

export function loadSeatPlan(scopeKey?: string): SavedSeatPlan | undefined {
  const storage = getStorage();
  if (!storage || !scopeKey) {
    return undefined;
  }
  try {
    const raw = storage.getItem(SEAT_PREFIX + scopeKey);
    if (!raw) {
      return undefined;
    }
    const parsed = JSON.parse(raw) as Partial<SavedSeatPlan>;
    const count = parsed.count === 3 || parsed.count === 4 ? parsed.count : undefined;
    if (!count || !Array.isArray(parsed.ids)) {
      return undefined;
    }
    const seen = new Set<string>();
    const ids = Array.from({ length: count }, (_, i) => {
      const id = typeof parsed.ids![i] === "string" ? parsed.ids![i]! : "";
      if (!id || seen.has(id)) {
        return "";
      }
      seen.add(id);
      return id;
    });
    const human =
      parsed.human === null
        ? null
        : typeof parsed.human === "number" &&
            Number.isInteger(parsed.human) &&
            parsed.human >= 0 &&
            parsed.human < count
          ? parsed.human
          : 0;
    return { count, ids, human };
  } catch {
    return undefined;
  }
}

export function saveSeatPlan(scopeKey: string | undefined, plan: SavedSeatPlan): void {
  const storage = getStorage();
  if (!storage || !scopeKey) {
    return;
  }
  try {
    storage.setItem(
      SEAT_PREFIX + scopeKey,
      JSON.stringify({
        count: plan.count,
        ids: plan.ids.slice(0, plan.count),
        human: plan.human,
      }),
    );
  } catch {
    // 忽略受限环境或配额错误，不影响正常开局。
  }
}

export function loadSavedRules(): Rules {
  const storage = getStorage();
  if (!storage) {
    return { ...defaultRules };
  }
  try {
    const raw = storage.getItem(RULES_KEY);
    if (!raw) {
      return { ...defaultRules };
    }
    const parsed = JSON.parse(raw) as Partial<Record<keyof Rules, unknown>>;
    const next: Rules = { ...defaultRules };
    for (const key of Object.keys(defaultRules) as (keyof Rules)[]) {
      if (typeof parsed[key] === "boolean") {
        next[key] = parsed[key];
      }
    }
    return next;
  } catch {
    return { ...defaultRules };
  }
}

export function saveRules(rules: Rules): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(RULES_KEY, JSON.stringify(rules));
  } catch {
    // 忽略存储异常。
  }
}

export function reconcileSeatPlan(
  people: readonly Person[],
  saved?: SavedSeatPlan,
): SavedSeatPlan & { missingSeats: number[] } {
  const validIds = new Set(people.map((p) => p.id));
  if (!saved) {
    const count: 3 | 4 = people.length === 3 ? 3 : 4;
    const ids = Array.from({ length: count }, (_, i) => people[i]?.id ?? "");
    const missingSeats = ids.flatMap((id, i) => (id ? [] : [i]));
    return { count, ids, human: 0, missingSeats };
  }
  const seen = new Set<string>();
  const missingSeats: number[] = [];
  const ids = Array.from({ length: saved.count }, (_, i) => {
    const id = saved.ids[i] ?? "";
    if (id && validIds.has(id) && !seen.has(id)) {
      seen.add(id);
      return id;
    }
    missingSeats.push(i);
    return "";
  });
  const human =
    saved.human === null ? null : saved.human >= 0 && saved.human < saved.count ? saved.human : 0;
  return { count: saved.count, ids, human, missingSeats };
}

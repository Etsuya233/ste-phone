import assert from "node:assert/strict";
import test from "node:test";
import {
  loadSavedRules,
  loadSeatPlan,
  reconcileSeatPlan,
  saveRules,
  saveSeatPlan,
} from "./lobby-storage.ts";
import { defaultRules } from "./rules/index.ts";

function installMockStorage() {
  const store = new Map<string, string>();
  const mock = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  } as Storage;
  const original = globalThis.localStorage;
  Object.defineProperty(globalThis, "localStorage", { value: mock, configurable: true });
  return () => {
    Object.defineProperty(globalThis, "localStorage", { value: original, configurable: true });
  };
}

test("按资料空间记忆上次座位与人物，并在人物缺失时保留其余座次", () => {
  const restore = installMockStorage();
  try {
    const scope = "chat-a::scope-1";
    saveSeatPlan(scope, { count: 4, ids: ["c", "a", "d", "b"], human: 2 });
    const loaded = loadSeatPlan(scope);
    assert.deepEqual(loaded, { count: 4, ids: ["c", "a", "d", "b"], human: 2 });
    assert.equal(loadSeatPlan("chat-b::scope-2"), undefined);

    const people = [
      { id: "a", name: "小夏" },
      { id: "b", name: "阿明" },
      { id: "c", name: "小林" },
    ];
    const reconciled = reconcileSeatPlan(people, loaded);
    assert.deepEqual(reconciled, {
      count: 4,
      ids: ["c", "a", "", "b"],
      human: 2,
      missingSeats: [2],
    });
  } finally {
    restore();
  }
});

test("房规持久化会与默认规则合并，兼容未来新增字段", () => {
  const restore = installMockStorage();
  try {
    saveRules({ ...defaultRules, clockwise: false, jokers: true });
    const loaded = loadSavedRules();
    assert.equal(loaded.clockwise, false);
    assert.equal(loaded.jokers, true);
    assert.equal(loaded.requireDiamondFour, defaultRules.requireDiamondFour);
  } finally {
    restore();
  }
});

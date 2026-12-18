import assert from "node:assert/strict";
import test from "node:test";
import type { MatchSummary } from "../game-sdk/public.ts";
import { playerStats, standings } from "./results.ts";

const a = { id: "a", name: "甲" };
const b = { id: "b", name: "乙" };
const c = { id: "c", name: "甲" };
const match = { player: a, opponent: b, createdAt: 1, detail: "" };
const results: MatchSummary[] = [
  { ...match, id: "5" },
  { ...match, id: "4", result: "win" },
  { ...match, id: "3", player: b, opponent: c, result: "win" },
  { ...match, id: "2", player: b, opponent: a, result: "loss" },
  { ...match, id: "1", player: { ...a, name: "旧名" }, opponent: c, result: "win" },
];
test("胜率只看已结束对局，连胜从最近一次完成的对局开始计算", () => {
  assert.deepEqual(playerStats(results), { played: 4, wins: 3, rate: "75%", streak: 2 });
  assert.deepEqual(playerStats(results.slice(0, 1)), { played: 0, wins: 0, rate: "—", streak: 0 });
});
test("按角色身份合并两边的胜负，区分同名角色，保留最近名称", () => {
  assert.deepEqual(standings(results), [
    { person: a, played: 3, wins: 3, rate: 1 },
    { person: b, played: 3, wins: 1, rate: 1 / 3 },
    { person: c, played: 2, wins: 0, rate: 0 },
  ]);
});

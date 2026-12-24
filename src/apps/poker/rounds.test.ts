import assert from "node:assert/strict";
import test from "node:test";
import {
  currentRound,
  handsAt,
  playStackEntries,
  position,
  previewSelection,
  rounds,
  tablePlayContext,
  turnPath,
} from "./ui/rounds.ts";
import { applyAction, deal, defaultRules } from "./rules/index.ts";
import type { TableEvent } from "./domain.ts";

test("连续出牌和插话时，画面里的手牌随出牌动作扣除且不改动实时牌局", () => {
  const initial = deal(4, defaultRules, () => 0.9999);
  const opening = applyAction(initial, 3, 0, { type: "play_cards", cards: ["♦4"] });
  const chat = applyAction(opening, 0, 1, { type: "say", text: "我也有" });
  const live = applyAction(chat, 0, 1, { type: "play_cards", cards: ["♣4"] });
  assert.deepEqual(handsAt(live, 0), initial.hands);
  assert.deepEqual(handsAt(live, 1), opening.hands);
  assert.equal(handsAt(live, 3), live.hands);
  assert.equal(live.hands[0]!.length, 12);
});

test("只保留本轮各席最近一手和后续过牌，聊天、再入和下一轮互不干扰", () => {
  const events: TableEvent[] = [
    {
      time: "12:00:00",
      seq: 1,
      type: "play_cards",
      seat: 0,
      handType: "单张",
      cards: ["♦4"],
      remaining: 17,
      next: 1,
    },
    { time: "12:00:00", seq: 2, type: "skip_turn", seat: 1, next: 2, cleared: false },
    {
      time: "12:00:00",
      seq: 3,
      type: "play_cards",
      seat: 2,
      handType: "单张",
      cards: ["♥4"],
      remaining: 16,
      next: 0,
    },
    { time: "12:00:00", seq: 4, type: "skip_turn", seat: 0, next: 1, cleared: false },
    { time: "12:00:00", seq: 5, type: "say", seat: 0, text: "你要不要？" },
    {
      time: "12:00:00",
      seq: 6,
      type: "play_cards",
      seat: 1,
      handType: "单张",
      cards: ["♦5"],
      remaining: 16,
      next: 2,
    },
    { time: "12:00:00", seq: 7, type: "skip_turn", seat: 2, next: 0, cleared: false },
    { time: "12:00:00", seq: 8, type: "skip_turn", seat: 0, next: 1, cleared: true },
    { time: "12:00:00", seq: 9, type: "say", seat: 1, text: "我接着出" },
    {
      time: "12:00:00",
      seq: 10,
      type: "play_cards",
      seat: 1,
      handType: "单张",
      cards: ["♥6"],
      remaining: 15,
      next: 2,
    },
  ];
  const before = currentRound(events, 4, false);
  assert.equal(before.leader, 2);
  assert.deepEqual(before.piles.get(0), { play: events[0], pass: events[3] });
  const reentry = currentRound(events, 6, false);
  assert.equal(reentry.leader, 1);
  assert.deepEqual(reentry.piles.get(1), { play: events[5] });
  assert.deepEqual(currentRound(events, 8, true).piles.get(0), {
    play: events[0],
    pass: events[7],
  });
  assert.equal(currentRound(events, 8, false).piles.size, 0);
  assert.deepEqual([...currentRound(events, 10, false).piles.keys()], [1]);
  assert.deepEqual(
    rounds(events).map((round) => round.map((e) => e.seq)),
    [[1, 2, 3, 4, 6, 7, 8], [10]],
  );
});

test("跟随任意座位，轮转路径越过空位和椭圆起点时保持房规方向", () => {
  for (const count of [3, 4]) {
    for (let viewer = 0; viewer < count; viewer++) {
      assert.equal(position(viewer, viewer, count), "bottom");
      assert.equal(position((viewer + 1) % count, viewer, count), "left");
      assert.equal(position((viewer + count - 1) % count, viewer, count), "right");
      for (let seat = 0; seat < count; seat++) {
        const next = (seat + 1) % count;
        const cw = turnPath(seat, next, viewer, count, true);
        const ccw = turnPath(next, seat, viewer, count, false);
        const arc = count === 3 && position(seat, viewer, count) === "left" ? 50 : 25;
        assert.equal(parseFloat(cw["--to"]) - parseFloat(cw["--from"]), arc);
        assert.equal(parseFloat(ccw["--to"]) - parseFloat(ccw["--from"]), -arc);
      }
    }
  }
});

test("实时选牌预览能准确提示首手 ♦4、压牌结果与非法组合", () => {
  const initial = deal(4, defaultRules, () => 0.9999);
  assert.equal(previewSelection(initial, []), null);
  assert.deepEqual(previewSelection(initial, ["♦4"]), { tone: "valid", text: "单张 · 可出" });
  assert.deepEqual(previewSelection(initial, ["♣5"]), {
    tone: "warn",
    text: "单张 · 首手须带♦4",
  });
  const afterOpen = applyAction(initial, initial.turn!, 0, {
    type: "play_cards",
    cards: ["♦4"],
  });
  assert.deepEqual(previewSelection(afterOpen, ["♠5"]), {
    tone: "valid",
    text: "单张 · 可压过",
  });
  assert.deepEqual(previewSelection(afterOpen, ["♦4", "♣5"]), {
    tone: "invalid",
    text: "非合法牌型",
  });
  assert.deepEqual(previewSelection(afterOpen, ["♦4", "♣5", "♥6", "♠7", "♦8", "♣9"]), {
    tone: "invalid",
    text: "最多选 5 张",
  });
});

test("牌桌展示上下文能返回被压掉的上一手，并在清台后保留上一轮参考", () => {
  const events: TableEvent[] = [
    {
      time: "12:00:00",
      seq: 1,
      type: "play_cards",
      seat: 0,
      handType: "单张",
      cards: ["♦4"],
      remaining: 12,
      next: 1,
    },
    {
      time: "12:00:00",
      seq: 2,
      type: "play_cards",
      seat: 1,
      handType: "单张",
      cards: ["♥4"],
      remaining: 12,
      next: 2,
    },
    { time: "12:00:00", seq: 3, type: "skip_turn", seat: 2, next: 0, cleared: false },
    { time: "12:00:00", seq: 4, type: "skip_turn", seat: 0, next: 1, cleared: true },
    {
      time: "12:00:00",
      seq: 5,
      type: "play_cards",
      seat: 1,
      handType: "对子",
      cards: ["♦5", "♣5"],
      remaining: 10,
      next: 2,
    },
  ];
  const beaten = tablePlayContext(events, 2, false);
  assert.equal(beaten.leader, 1);
  assert.equal(beaten.previousPlay?.seq, 1);
  assert.equal(beaten.previousPiles.size, 0);

  const afterClear = tablePlayContext(events, 4, false);
  assert.equal(afterClear.piles.size, 0);
  assert.equal(afterClear.leader, undefined);
  assert.equal(afterClear.lastClearedPlay?.seq, 2);
  assert.equal(afterClear.previousPiles.get(0)?.play?.seq, 1);
  assert.equal(afterClear.previousPiles.get(2)?.pass?.seq, 3);

  const newRound = tablePlayContext(events, 5, false);
  assert.equal(newRound.leader, 1);
  assert.equal(newRound.previousPlay, undefined);
  assert.equal(newRound.lastClearedPlay, undefined);
  // 新一轮尚未行动的座位仍可回看上一轮的出牌与过牌。
  assert.equal(newRound.piles.get(1)?.play?.seq, 5);
  assert.equal(newRound.piles.get(0), undefined);
  assert.equal(newRound.previousPiles.get(0)?.play?.seq, 1);
  assert.equal(newRound.previousPiles.get(2)?.pass?.seq, 3);
});

test("可滚动牌堆按出牌组织条目，把紧随其后的过牌和清台合并附注", () => {
  const events: TableEvent[] = [
    {
      time: "12:00:00",
      seq: 1,
      type: "play_cards",
      seat: 0,
      handType: "单张",
      cards: ["♦4"],
      remaining: 12,
      next: 1,
    },
    { time: "12:00:00", seq: 2, type: "say", seat: 1, text: "先让一手" },
    { time: "12:00:00", seq: 3, type: "skip_turn", seat: 1, next: 2, cleared: false },
    {
      time: "12:00:00",
      seq: 4,
      type: "play_cards",
      seat: 2,
      handType: "单张",
      cards: ["♠5"],
      remaining: 12,
      next: 0,
    },
    { time: "12:00:00", seq: 5, type: "skip_turn", seat: 0, next: 1, cleared: false },
    { time: "12:00:00", seq: 6, type: "skip_turn", seat: 1, next: 2, cleared: true },
    {
      time: "12:00:00",
      seq: 7,
      type: "play_cards",
      seat: 2,
      handType: "对子",
      cards: ["♦6", "♣6"],
      remaining: 10,
      next: 0,
    },
  ];
  const mid = playStackEntries(events, 6, false);
  assert.equal(mid.length, 2);
  assert.deepEqual(mid[0]?.passes, [1]);
  assert.equal(mid[0]?.cleared, false);
  assert.equal(mid[0]?.isCurrentLead, false);
  assert.deepEqual(mid[1]?.passes, [0, 1]);
  assert.equal(mid[1]?.cleared, true);
  assert.equal(mid[1]?.isCurrentLead, false);

  const nextRound = playStackEntries(events, 7, false);
  assert.equal(nextRound.length, 3);
  assert.equal(nextRound[2]?.round, 2);
  assert.equal(nextRound[2]?.isCurrentLead, true);
});

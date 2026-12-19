import assert from "node:assert/strict";
import test from "node:test";
import { currentRound, handsAt, position, rounds, turnPath } from "./ui/rounds.ts";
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
      seq: 1,
      type: "play_cards",
      seat: 0,
      handType: "单张",
      cards: ["♦4"],
      remaining: 17,
      next: 1,
    },
    { seq: 2, type: "skip_turn", seat: 1, next: 2, cleared: false },
    {
      seq: 3,
      type: "play_cards",
      seat: 2,
      handType: "单张",
      cards: ["♥4"],
      remaining: 16,
      next: 0,
    },
    { seq: 4, type: "skip_turn", seat: 0, next: 1, cleared: false },
    { seq: 5, type: "say", seat: 0, text: "你要不要？" },
    {
      seq: 6,
      type: "play_cards",
      seat: 1,
      handType: "单张",
      cards: ["♦5"],
      remaining: 16,
      next: 2,
    },
    { seq: 7, type: "skip_turn", seat: 2, next: 0, cleared: false },
    { seq: 8, type: "skip_turn", seat: 0, next: 1, cleared: true },
    { seq: 9, type: "say", seat: 1, text: "我接着出" },
    {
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

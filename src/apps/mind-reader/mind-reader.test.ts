import test from "node:test";
import assert from "node:assert/strict";
import type { Game } from "./game-records.ts";
import { inspectGame, play } from "./mind-reader.ts";

const initial: Game = {
  createdAt: 1,
  player: { id: "p", name: "玩家" },
  partner: { id: "a", name: "搭档" },
  category: "虚构人物",
  secret: "绝密答案",
  events: [],
};

test("聊天、独白、表情和求提示不消耗次数，只有正式回答能解除待答题", () => {
  let game = play(initial, { type: "question", text: "会飞吗？" });
  game = play(game, { type: "chat", text: "猜猜看" });
  game = play(game, { type: "expression", text: "思考" });
  game = play(game, { type: "thought", text: "难道是天使？" });
  game = play(game, { type: "requestHint", text: "给点提示吧" });
  assert.deepEqual(inspectGame(game), {
    questions: 1,
    guesses: 0,
    pending: { type: "question", text: "会飞吗？" },
    expression: "思考",
  });
  assert.throws(() => play(game, { type: "guess", text: "天使" }), /上一题/);
  assert.throws(() => play(game, { type: "verdict", text: "猜对了" }), /先等待/);
  assert.throws(() => play(game, { type: "answer", text: " " }), /不能为空/);
  game = play(game, { type: "answer", text: "只在晚上" });
  assert.equal(inspectGame(game).pending, undefined);
  assert.throws(() => play(game, { type: "answer", text: "是" }), /没有待回答/);
});

test("二十问后仍可猜测，三次猜错即获胜，局后聊天不改变结果和次数", () => {
  let game = initial;
  for (let i = 0; i < 20; i++) {
    game = play(game, { type: "question", text: "问题" + i });
    game = play(game, { type: "answer", text: "否" });
  }
  assert.throws(() => play(game, { type: "question", text: "继续？" }), /次数已用完/);
  for (let i = 0; i < 3; i++) {
    game = play(game, { type: "guess", text: "答案" + i });
    assert.equal(play(game, { type: "verdict", text: "猜对了" }).result, "lost");
    game = play(game, { type: "verdict", text: "猜错了" });
  }
  game = play(game, { type: "chat", text: "再来吗？" });
  game = play(game, { type: "say", text: "好啊！" });
  assert.equal(game.result, "won");
  assert.deepEqual(inspectGame(game), { questions: 20, guesses: 3, expression: "" });
  assert.throws(() => play(game, { type: "guess", text: "再猜一个" }), /结束/);
  assert.throws(() => play(game, { type: "resign" }), /结束/);
});

test("任一方认输都结束待答，局后不能再判定猜测", () => {
  const game = play(initial, { type: "guess", text: "哪吒" });
  for (const type of ["resign", "playerResign"] as const) {
    const end = play(game, { type });
    assert.equal(end.result, type === "resign" ? "partnerResigned" : "resigned");
    assert.equal(inspectGame(end).pending, undefined);
    assert.throws(() => play(end, { type: "verdict", text: "猜对了" }), /结束/);
  }
});

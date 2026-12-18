import test from "node:test";
import assert from "node:assert/strict";
import { readGameData, type PartnerEvent, type Game } from "./game-records.ts";
import { gamePrompt } from "./mind-reader-agent.ts";
import { inspectGame, playMoves, respond, readPlan } from "./mind-reader.ts";

const initial: Game = {
  id: "match",
  createdAt: 1,
  player: { id: "p", name: "玩家" },
  partner: { id: "a", name: "搭档" },
  category: "虚构人物",
  secret: "绝密答案",
  events: [],
};

test("插话、闲聊和提示不推进提问，封存答案不会进入模型输入", () => {
  let game = playMoves(initial, [{ type: "question", text: "他会飞吗？" }]);
  game = respond(game, { type: "chat", text: "你觉得呢？" });
  game = playMoves(game, [{ type: "say", text: "我觉得会。" }]);
  game = respond(game, { type: "chat", text: "有翅膀" });
  for (let i = 0; i < 40; i++) {
    game = respond(game, { type: "chat", text: "你猜猜看" + i });
  }
  assert.equal(inspectGame(game).pending?.text, "他会飞吗？");
  assert.throws(
    () => readPlan(game, JSON.stringify({ actions: [{ type: "guess", text: "天使" }] })),
    /上一题/,
  );
  assert.throws(() => respond(game, { type: "verdict", text: "猜对了" }), /先等待/);
  game = respond(game, { type: "answer", text: "只在晚上" });
  assert.equal(inspectGame(game).questions, 1);
  assert.equal(inspectGame(game).pending, undefined);
  const prompt = gamePrompt(game, "answer");
  assert.doesNotMatch(prompt, /绝密答案|secret/);
  assert.match(prompt, /有翅膀/);
  assert.match(prompt, /只在晚上/);
});

test("提问上限独立于猜测，三次猜错后不能再行动，伪造战绩会被拒绝", () => {
  let game = initial;
  for (let i = 0; i < 20; i++) {
    game = playMoves(game, [{ type: "question", text: "问题" + i }]);
    game = respond(game, { type: "answer", text: "否" });
  }
  assert.throws(
    () => readPlan(game, '{"actions":[{"type":"question","text":"继续？"}]}'),
    /次数已用完/,
  );
  for (let i = 0; i < 3; i++) {
    assert.equal(game.result, undefined);
    game = playMoves(game, [{ type: "guess", text: "答案" + i }]);
    assert.equal(respond(game, { type: "verdict", text: "猜对了" }).result, "lost");
    game = respond(game, { type: "verdict", text: "猜错了" });
  }
  assert.equal(game.result, "won");
  assert.throws(() => respond(game, { type: "chat", text: "继续" }), /结束/);
  assert.throws(() => readGameData({ version: 1, games: [{ ...game, result: "lost" }] }), /战绩/);
  assert.throws(() => readGameData({ version: 1, games: [game, initial] }), /无效/);
});

test("整批校验拒绝越权动作、双重提问、失控等待和过密唤醒", () => {
  const ask = { type: "question", text: "是动物吗？" };
  for (const actions of [
    [ask, ask],
    [ask, { type: "answer", text: "是" }],
    [{ type: "wait", seconds: 601 }, ask],
    [{ type: "resign" }, ask],
    [{ type: "say", text: "我赢了" }],
  ]) {
    assert.throws(() => readPlan(initial, JSON.stringify({ actions })));
  }
  assert.throws(() => readPlan(initial, JSON.stringify({ actions: [ask], wakeAfter: 0 })));
  assert.deepEqual(initial.events, []);
  assert.equal(playMoves(initial, [{ type: "resign" }]).result, "partnerResigned");
});

test("长文本、多动作和早期角色发言在恢复对局后完整保留，等待和提醒可到 600 秒", () => {
  const text = "很长的线索".repeat(120);
  const actions: PartnerEvent[] = [
    { type: "expression", text: "仍在考虑应该从哪个方向来缩小范围" },
    ...Array.from({ length: 35 }, (_, i) => ({
      type: "say" as const,
      text: i === 0 ? "最早的发言" : text,
    })),
    { type: "question", text },
  ];
  const plan = readPlan(
    initial,
    JSON.stringify({ actions: [{ type: "wait", seconds: 600 }, ...actions], wakeAfter: 600 }),
  );
  assert.equal(plan.wakeAfter, 600);
  assert.equal(readPlan(initial, JSON.stringify({ actions, wakeAfter: 1 })).wakeAfter, 1);
  assert.throws(() => readPlan(initial, JSON.stringify({ actions, wakeAfter: 601 })));
  const game = respond(playMoves({ ...initial, secret: text }, actions), { type: "answer", text });
  const restored = readGameData({ version: 1, games: [game] }).games[0]!;
  assert.deepEqual(JSON.parse(gamePrompt(restored, "resume")).events, game.events);
});

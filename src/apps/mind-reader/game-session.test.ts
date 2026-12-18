import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { GameSession } from "./game-session.ts";
import type { ActionPlan } from "./mind-reader.ts";

test("等待期间有新输入，保留说过的话，丢弃尚未执行的动作", async () => {
  const played: string[] = [];
  const enteredWait = Promise.withResolvers<void>();
  const session = new GameSession({
    decide: async (trigger) =>
      trigger === "start"
        ? {
            actions: [
              { type: "say", text: "准备好了" },
              { type: "wait", seconds: 3 },
              { type: "question", text: "旧动作" },
            ],
          }
        : { actions: [{ type: "question", text: "新动作" }] },
    status(phase) {
      if (phase === "playing") {
        enteredWait.resolve();
      }
    },
    async commit(batch) {
      played.push(...batch.map((a) => (a.type === "resign" ? "" : a.text)));
    },
    paused: assert.fail,
    failed: assert.fail,
  });
  const first = session.dispatch("start", "game");
  await enteredWait.promise;
  await session.dispatch("answer", "game");
  await first;
  assert.deepEqual(played, ["准备好了", "新动作"]);
});

test("旧请求即使忽略取消信号并迟到也无法提交结果或设置闹钟", async () => {
  const first = Promise.withResolvers<ActionPlan>();
  const played: string[] = [];
  const session = new GameSession({
    decide: async (trigger) =>
      trigger === "start" ? first.promise : { actions: [{ type: "say", text: "新" }] },
    status() {},
    paused: assert.fail,
    failed: assert.fail,
    async commit(batch) {
      played.push(...batch.map((a) => (a.type === "resign" ? "" : a.text)));
    },
  });
  const waiting = session.dispatch("start", "game");
  await session.dispatch("resume", "game");
  first.resolve({ actions: [{ type: "say", text: "旧" }], wakeAfter: 20 });
  await waiting;
  assert.deepEqual(played, ["新"]);
});

test("用户继续输入会撤销预约，同一轮只主动唤醒一次", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const triggers: string[] = [];
  const session = new GameSession({
    async decide(trigger) {
      triggers.push(trigger);
      return { actions: [{ type: "say", text: "提醒" }], wakeAfter: 30 };
    },
    async commit() {},
    status() {},
    paused: assert.fail,
    failed: assert.fail,
  });
  await session.dispatch("start", "game");
  t.mock.timers.tick(20000);
  await session.dispatch("resume", "game");
  t.mock.timers.tick(15000);
  assert.deepEqual(triggers, ["start", "resume"]);
  t.mock.timers.tick(15000);
  await setImmediate();
  t.mock.timers.tick(120000);
  assert.deepEqual(triggers, ["start", "resume", "idle"]);
});

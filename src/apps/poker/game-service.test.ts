import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { setImmediate, setTimeout } from "node:timers/promises";
import {
  contentText,
  createAssistantMessageEventStream,
  type AssistantMessage,
  type JsonObject,
  type Message,
} from "@earendil-works/pi-ai";
import { appData } from "../../../tests/fixtures/app-data.ts";
import type { AiTransport } from "../../core/ai/public.ts";
import type { GameAgentOptions } from "../settings/public.ts";
import { PokerService } from "./game-service.ts";
import { defaultRules } from "./rules/index.ts";
import type { Setup } from "./domain.ts";

const model = {
  id: "api",
  model: "模拟",
  name: "游戏",
  baseUrl: "https://example.com",
  apiKey: "secret",
  customHeaders: { Auth: "opaque" },
};
const players = ["甲", "乙", "丙", "丁"].map((name, i) => ({
  name,
  id: String(i),
  profileText: "人物资料" + name,
}));
const setup: Setup = { ids: ["0", "1", "2"], human: 2, rules: defaultRules };
type Call = [string, JsonObject?];
interface Request {
  sessionId?: string;
  seat: number;
  signal: AbortSignal;
  apiKey: string;
  maxTokens?: number;
  maxRetries?: number;
  messages: Message[];
  reply(...calls: Call[]): void;
  fail(reason: string, stop?: "length" | "error", partial?: string): void;
}

// 只替换模型传输。测试显式选择哪一席先返回，以便在请求和工具之间推进牌桌。
function controlledTransport(requests: Request[], abort: boolean): AiTransport {
  return {
    createStream(connection, operation) {
      return (selected, context, options) => {
        const stream = createAssistantMessageEventStream();
        const id = "mock-" + requests.length;
        const signal = options!.signal!;
        function finish(
          stopReason: AssistantMessage["stopReason"],
          content: AssistantMessage["content"],
          errorMessage?: string,
        ) {
          signal.removeEventListener("abort", cancel);
          stream.end({
            role: "assistant",
            timestamp: Date.now(),
            content,
            stopReason,
            errorMessage,
            api: selected.api,
            provider: selected.provider,
            model: selected.id,
            usage: {
              input: 1,
              output: 1,
              cacheRead: 0,
              cacheWrite: 0,
              totalTokens: 2,
              cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
            },
          });
        }
        function cancel() {
          finish("aborted", [], "已取消");
        }
        if (abort) {
          signal.addEventListener("abort", cancel);
        }
        requests.push({
          seat: operation!.seat!,
          sessionId: options?.sessionId,
          signal,
          apiKey: connection.apiKey,
          maxTokens: options?.maxTokens,
          maxRetries: options?.maxRetries,
          messages: context.messages.slice(),
          reply(...calls) {
            finish(calls.length ? "toolUse" : "stop", [
              { type: "text", text: "私下正文" + id },
              ...calls.map(([name, args], i) => ({
                type: "toolCall" as const,
                name,
                id: id + "-" + i,
                arguments: args ?? {},
              })),
            ]);
          },
          fail(reason, stop = "error", partial) {
            finish(stop, partial ? [{ type: "text", text: partial }] : [], reason);
          },
        });
        operation!.onRequest!(id);
        return stream;
      };
    },
  };
}

async function fixture(t: TestContext, options = setup, abort = true) {
  const requests: Request[] = [];
  let current = { id: "same", name: "相同聊天" };
  let changeChat = () => {};
  let changeData = () => {};
  let changeModel = () => {};
  let changePreference = () => {};
  let revision = 1;
  let scopeId = "test";
  let override: string | null = null;
  let config: GameAgentOptions = { retries: 0, retrySeconds: 0, maxTokens: null, requestLimit: 1 };
  let connection = { ...model };
  const data = appData({}).getSnapshot();
  const service = new PokerService({
    appId: "poker",
    data: appData({
      getSnapshot: () => ({ ...data, context: { ...data.context, scopeId }, revision }),
      readCharacters: async () =>
        players.map((p) => ({ ...p, profileText: p.profileText + "-" + revision })),
      subscribe(listener) {
        changeData = listener;
        return () => {};
      },
    }),
    chat: {
      getSnapshot: () => current,
      subscribe(listener) {
        changeChat = listener;
        return () => {};
      },
    },
    connections: {
      getSnapshot: () => ({ connections: [connection], defaultModelConnectionId: null }),
      getConnection: () => connection,
      subscribe(listener) {
        changeModel = listener;
        return () => {};
      },
    },
    modelPreference: {
      getSnapshot: () => model.id,
      subscribe(listener) {
        changePreference = listener;
        return () => {};
      },
      getOverride: () => override,
      setOverride(_, id) {
        override = id;
        changePreference();
      },
      select() {},
      mindReaderChatMode: () => "interrupt",
      setMindReaderChatMode() {},
      mindReaderStoryTools: () => false,
      setMindReaderStoryTools() {},
      getAgentOptions: () => config,
      setAgentOptions(change) {
        config = { ...config, ...change };
        changePreference();
      },
    },
    transport: controlledTransport(requests, abort),
  });
  t.after(() => service.quit());
  service.open();
  await setImmediate();
  // 固定洗牌不交换，最后一个座位拿到 ♦4。
  t.mock.method(Math, "random", () => 1 - Number.EPSILON);
  const game = () => service.getSnapshot().game!;
  const at = (seat: number) => requests.filter((r) => r.seat === seat);
  const last = (seat: number) => at(seat).at(-1)!;
  service.start(options);
  await setImmediate();
  return {
    game,
    service,
    requests,
    at,
    last,
    agent: (seat: number) => service.activityFor(seat).getSnapshot()!,
    say: (text: string) => service.send({ type: "say", text }, game().table.turnId, game().id),
    updateModel(change: Partial<typeof model>) {
      connection = { ...connection, ...change };
      changeModel();
    },
    reloadChat() {
      current = { ...current };
      changeChat();
    },
    revise(anotherScope = scopeId) {
      scopeId = anotherScope;
      revision++;
      changeData();
    },
  };
}

function inputs(request: Request) {
  return request.messages
    .filter((m) => m.role === "user")
    .map((m) => JSON.parse(contentText(m.content)));
}

function results(request: Request) {
  return request.messages.filter((m) => m.role === "toolResult");
}

test("三人或四人开局建齐私有会话，每人只获得自己的手牌、资料和完整公开状态", async (t) => {
  const { requests, service, game, agent } = await fixture(t);
  assert.equal(requests.length, 2);
  assert.equal(game().table.turn, 2);
  assert.equal(agent(2), undefined);
  for (const r of requests) {
    const [first] = inputs(r);
    assert.match(first.time, /^\d{2}:\d{2}:\d{2}$/);
    assert.equal(first.seat, r.seat);
    assert.equal(first.profile, players[r.seat]!.profileText + "-1");
    assert.deepEqual(first.hand, game().table.hands[r.seat]);
    assert.deepEqual(first.remaining, [17, 17, 18]);
    assert.equal(first.hands, undefined);
    assert.equal(first.turnId, 0);
    assert.equal(first.turn, 2);
    assert.deepEqual(first.events, []);
    assert.equal(r.maxRetries, 0);
    r.reply();
  }
  await setImmediate();
  assert.deepEqual(game().table.events, []);
  service.open();
  assert.equal(service.activityFor(0), service.activityFor(0));
  assert.equal(service.getSnapshot().seats[0]!.requests, 1);
  service.pause();
  service.start({ ...setup, ids: ["0", "1", "2", "3"], human: null });
  await setImmediate();
  assert.equal(requests.length, 6);
  assert.ok(requests.every((request) => request.sessionId));
  assert.equal(new Set(requests.map((request) => request.sessionId)).size, 6);
  assert.throws(() => service.send({ type: "skip_turn" }, 0, game().id), /旁观/);
  requests.at(-4)!.reply(["say", { text: "来打牌" }]);
  await setImmediate();
  assert.equal(game().table.events.length, 1);
  assert.equal(requests.length, 6);
  assert.equal(agent(0).peekQueuedMessages().length, 0);
  assert.deepEqual(
    service.getSnapshot().seats.map((s) => s?.queued),
    [0, 1, 1, 1],
  );
  for (const seat of [1, 2, 3]) {
    assert.equal(agent(seat).peekQueuedMessages().length, 1);
    requests[seat + 2]!.reply();
  }
  await setImmediate();
  assert.equal(requests.length, 9);
  assert.deepEqual(
    service.getSnapshot().seats.map((s) => s?.queued),
    [0, 0, 0, 0],
  );
  assert.equal(requests.filter((r) => r.seat === 0).length, 2);
  for (const request of requests.slice(6)) {
    assert.deepEqual(inputs(request).slice(1), game().table.events);
    assert.doesNotMatch(JSON.stringify(request.messages), /私下正文mock-2/);
  }
});

test("自己发言和插话交错时不丢消息，私查与发言无论先后都要续答", async (t) => {
  const { game, last, at, say } = await fixture(t);
  say("较早的发言");
  last(0).reply(["say", { text: "已送达" }], ["get_game_state"]);
  last(1).reply(["get_game_state"], ["say", { text: "收到" }]);
  await setImmediate();
  for (const seat of [0, 1]) {
    assert.equal(at(seat).length, 2);
    assert.deepEqual(
      inputs(last(seat)).slice(1),
      game().table.events.filter((e) => e.seat !== seat),
    );
    assert.equal(results(last(seat)).length, 2);
    const state = JSON.parse(
      contentText(results(last(seat)).find((r) => r.toolName === "get_game_state")!.content),
    );
    assert.deepEqual(state.hand, game().table.hands[seat]);
    assert.equal(state.hands, undefined);
    last(seat).reply();
  }
  await setImmediate();
  assert.equal(game().table.events.length, 3);
  say("再问一次");
  await setImmediate();
  last(0).reply(["get_game_state"], ["say", { text: "可以" }]);
  await setImmediate();
  assert.equal(at(0).length, 4);
  last(0).reply(["say", { text: "答完了" }], ["get_game_state"]);
  await setImmediate();
  assert.equal(at(0).length, 5);
});

test("查询不授予出牌机会，旧请求即使碰巧轮到本席也不能过牌", async (t) => {
  const { game, service, last, say } = await fixture(t);
  say("不改变机会");
  service.send({ type: "play_cards", cards: ["♦4"] }, 0, game().id);
  last(0).reply(["get_game_state"], ["skip_turn"]);
  await setImmediate();
  assert.equal(game().table.turn, 0);
  assert.equal(game().table.events.length, 2);
  assert.equal(results(last(0)).at(-1)!.isError, true);
  assert.deepEqual(inputs(last(0)).slice(1), game().table.events);
  last(0).reply(["skip_turn"]);
  await setImmediate();
  assert.equal(game().table.turn, 1);
  assert.equal(game().table.turnId, 3);
});

test("轮到本席沉默或只发言会得到私下提醒，成功出牌后同批较早的建议和纠错不再催答", async (t) => {
  const { game, last, at } = await fixture(t, { ...setup, human: 0 });
  last(2).reply();
  await setImmediate();
  assert.equal(inputs(last(2)).at(-1).type, "reminder");
  assert.match(inputs(last(2)).at(-1).time, /^\d{2}:\d{2}:\d{2}$/);
  last(2).reply(["say", { text: "我来" }]);
  await setImmediate();
  assert.equal(inputs(last(2)).at(-1).type, "reminder");
  last(2).reply(
    ["list_legal_plays"],
    ["list_legal_plays", { filter: { handType: "单张" } }],
    ["skip_turn"],
  );
  await setImmediate();
  const [summary, full, error] = results(last(2)).slice(-3);
  assert.equal(error!.isError, true);
  const failure = JSON.parse(contentText(error!.content));
  assert.match(failure.time, /^\d{2}:\d{2}:\d{2}$/);
  assert.match(failure.error, /自由出牌/);
  const list = JSON.parse(contentText(summary!.content));
  assert.match(list.time, /^\d{2}:\d{2}:\d{2}$/);
  assert.equal(list.canSkip, false);
  const single = list.summary.find((s: { handType: string }) => s.handType === "单张");
  assert.deepEqual(single, { handType: "单张", count: 1, example: { cards: ["♦4"] } });
  assert.deepEqual(JSON.parse(contentText(full!.content)).plays, [
    { cards: ["♦4"], handType: "单张" },
  ]);
  last(2).reply(["skip_turn"], ["list_legal_plays"], ["play_cards", single.example]);
  await setImmediate();
  assert.equal(at(2).length, 4);
  assert.equal(game().table.turn, 0);
  assert.deepEqual(
    game().table.events.map((e) => e.type),
    ["say", "play_cards"],
  );
});

test("其他人依次过牌清台后，先前生成的第二手不能消耗新机会，同批聊天仍有效", async (t) => {
  const { game, service, last, agent } = await fixture(t, { ...setup, human: 0 });
  last(1).reply();
  await setImmediate();
  const gate = Promise.withResolvers<void>();
  const release = agent(2).subscribe((event) => {
    if (event.type === "tool_execution_end" && event.toolName === "play_cards") {
      release();
      return gate.promise;
    }
  });
  const second = game().table.hands[2]![1]!;
  last(2).reply(
    ["play_cards", { cards: ["♦4"] }],
    ["play_cards", { cards: [second] }],
    ["say", { text: "轮到我啦" }],
  );
  await setImmediate();
  service.send({ type: "skip_turn" }, 1, game().id);
  await setImmediate();
  last(1).reply();
  await setImmediate();
  last(1).reply(["skip_turn"]);
  await setImmediate();
  assert.equal(game().table.turn, 2);
  assert.equal(game().table.target, null);
  gate.resolve();
  await setImmediate();
  assert.equal(results(last(2))[1]!.isError, true);
  assert.equal(game().table.turnId, 3);
  assert.deepEqual(
    game().table.events.map((e) => e.type),
    ["play_cards", "skip_turn", "skip_turn", "say"],
  );
  last(2).reply(["play_cards", { cards: [second] }]);
  await setImmediate();
  assert.equal(game().table.turn, 0);
});

test("同席等待 Pi 收尾后再回应，队列出队中停止再继续也不漏发、不重复", async (t) => {
  const { service, say, agent, last, at } = await fixture(t);
  const gate = Promise.withResolvers<void>();
  const release = agent(0).subscribe((event) => {
    if (event.type === "agent_end") {
      release();
      say("收尾期间");
      return gate.promise;
    }
  });
  last(0).reply();
  await setImmediate();
  assert.equal(agent(0).peekQueuedMessages().length, 1);
  assert.equal(at(0).length, 1);
  const cancel = agent(0).subscribe((event) => {
    if (event.type === "message_start" && event.message.role === "user") {
      cancel();
      service.stopSeat(0);
      say("停止期间");
      service.retrySeat(0);
    }
  });
  gate.resolve();
  await setImmediate();
  assert.equal(at(0).length, 2);
  assert.deepEqual(
    inputs(last(0))
      .slice(1)
      .map((m) => m.text),
    ["收尾期间", "停止期间"],
  );
});

test("逐手只计一次合法行动，冻结时下一席只接收消息，失败和单席停止需要分别解除", async (t) => {
  const { game, service, agent, last, requests } = await fixture(t, { ...setup, human: null });
  service.pause();
  service.stopSeat(2);
  assert.throws(() => service.step(), /先继续/);
  service.retrySeat(2);
  await setImmediate();
  assert.equal(requests.length, 3);
  service.step();
  service.step();
  await setImmediate();
  assert.equal(game().mode, "step");
  assert.equal(requests.length, 6);
  last(2).reply(["say", { text: "来吧" }], ["skip_turn"], ["get_game_state"]);
  await setImmediate();
  assert.equal(game().mode, "step");
  last(2).reply(["play_cards", { cards: ["♦4"] }], ["say", { text: "不会发出" }]);
  await setImmediate();
  assert.equal(game().mode, "paused");
  assert.deepEqual(
    game().table.events.map((e) => e.type),
    ["say", "play_cards"],
  );
  assert.equal(agent(0).peekQueuedMessages().length, 2);
  assert.equal(service.getSnapshot().seats[0]?.queued, 2);
  assert.equal(requests.length, 7);
  assert.equal(agent(2).state.messages.at(-1)?.role, "toolResult");
  service.step();
  await setImmediate();
  last(0).fail("模型临时不可用");
  await setImmediate();
  assert.equal(game().mode, "paused");
  assert.equal(service.getSnapshot().seats[0]?.phase, "failed");
  assert.throws(() => service.step(), /先继续/);
  service.retrySeat(0);
  service.step();
  await setImmediate();
  last(0).reply(["skip_turn"]);
  await setImmediate();
  assert.equal(game().mode, "paused");
  assert.equal(game().table.turn, 1);
  service.step();
  await setImmediate();
  last(1).reply(["skip_turn"]);
  await setImmediate();
  assert.equal(game().mode, "paused");
  assert.equal(game().table.turn, 2);
  assert.equal(game().table.target, null);
  assert.equal(game().table.events.length, 4);
  service.step();
  service.stopSeat(2);
  assert.equal(game().mode, "paused");
});

test("单席失败时照常投递，整桌暂停可解除单席阻塞，继续整桌保留另一个座位的停止状态", async (t) => {
  const { service, last, game, say, agent, at } = await fixture(t);
  last(0).fail("具体失败原因");
  last(1).reply(["say", { text: "还在吗" }]);
  await setImmediate();
  service.stopSeat(1);
  service.send({ type: "play_cards", cards: ["♦4"] }, 0, game().id);
  say("现在轮到甲");
  assert.equal(agent(0).peekQueuedMessages().length, 3);
  assert.equal(service.getSnapshot().seats[0]?.queued, 3);
  assert.equal(service.getSnapshot().seats[0]?.phase, "failed");
  service.pause();
  assert.throws(() => say("暂停期间"), /暂停/);
  service.retrySeat(0);
  await setImmediate();
  assert.equal(at(0).length, 1);
  service.resume();
  await setImmediate();
  assert.equal(at(0).length, 2);
  assert.deepEqual(inputs(last(0)).slice(1), game().table.events);
  assert.equal(service.getSnapshot().seats[0]?.queued, 0);
  last(0).reply(["skip_turn"]);
  await setImmediate();
  assert.equal(game().table.turn, 1);
  assert.equal(at(1).length, 1);
  assert.equal(service.getSnapshot().seats[1]?.phase, "paused");
});

test("换模型仅重建公开记录和初始身份，不给原来空闲的座位追加请求", async (t) => {
  const { agent, game, service, revise, updateModel, last, at } = await fixture(t, {
    ...setup,
    human: 0,
  });
  last(1).reply();
  last(2).reply(["play_cards", { cards: ["♦4"] }]);
  await setImmediate();
  assert.equal(at(1).length, 2);
  const old = agent(2);
  revise();
  await setImmediate();
  assert.equal(agent(2), old);
  updateModel({ baseUrl: "https://other.example.com" });
  assert.equal(game().mode, "paused");
  service.resume();
  await setImmediate();
  assert.notEqual(agent(2), old);
  assert.notEqual(last(1).sessionId, at(1)[0]!.sessionId);
  assert.equal(at(2).length, 1);
  assert.equal(at(1).length, 3);
  const [opening] = inputs(last(1));
  assert.equal(opening.profile, "人物资料乙-1");
  assert.equal(opening.turnId, 1);
  assert.deepEqual(opening.events, game().table.events);
  assert.equal(inputs(last(1)).length, 1);
  assert.doesNotMatch(JSON.stringify(last(1).messages), /私下正文/);
  const fresh = agent(2).state.messages.at(-1)!;
  assert.equal(fresh.role, "user");
  assert.deepEqual(JSON.parse(contentText(fresh.content)).hand, game().table.hands[2]);
  service.selectModel("deleted");
  assert.equal(service.getSnapshot().models.missing, true);
  assert.throws(() => service.resume(), /API/);
});

test("同一连接密钥和请求设置只作用于后续请求，保留 Pi 的失败原文", async (t) => {
  const { agent, last, updateModel, service, game } = await fixture(t);
  updateModel({ apiKey: "new-key", customHeaders: { Auth: "new-header" } });
  service.preferences.setAgentOptions({ maxTokens: 789, retries: 1 });
  assert.equal(game().mode, "running");
  last(0).fail("503 服务繁忙 secret opaque", "error", "半截正文");
  last(1).reply(["get_game_state"]);
  await setImmediate();
  const seat = service.getSnapshot().seats[0]!;
  assert.equal(seat.phase, "failed");
  assert.equal(seat.error, "503 服务繁忙 secret opaque");
  assert.equal(agent(0).state.errorMessage, seat.error);
  assert.equal(last(1).apiKey, "new-key");
  assert.equal(last(1).maxTokens, 789);
  service.retrySeat(0);
  await setImmediate();
  assert.doesNotMatch(JSON.stringify(last(0).messages), /半截正文/);
  last(0).fail("length", "length", "截断");
  await setImmediate();
  assert.equal(service.getSnapshot().seats[0]!.error, "模型回复达到输出上限");
});

test("临时错误按连续失败次数重试，成功后重新计数，暂停可立即取消等待", async (t) => {
  const { agent, last, service, at, say } = await fixture(t);
  service.preferences.setAgentOptions({ retries: 1 });
  last(0).fail("503 Service unavailable");
  await setImmediate();
  await setTimeout(5);
  assert.equal(at(0).length, 2);
  last(0).reply(["get_game_state"]);
  await setImmediate();
  last(0).fail("503 Service unavailable");
  await setImmediate();
  await setTimeout(5);
  assert.equal(at(0).length, 4);
  last(0).fail("503 Service unavailable");
  await setImmediate();
  assert.equal(service.getSnapshot().seats[0]?.phase, "failed");
  assert.equal(service.getSnapshot().seats[0]?.requests, 4);
  assert.equal(new Set(at(0).map((request) => request.sessionId)).size, 1);
  service.preferences.setAgentOptions({ retrySeconds: 60 });
  last(1).fail("503 Service unavailable");
  await setImmediate();
  assert.equal(service.getSnapshot().seats[1]?.phase, "thinking");
  say("排队");
  assert.equal(agent(1).peekQueuedMessages().length, 1);
  service.pause();
  service.resume();
  await setImmediate();
  assert.equal(at(1).length, 2);
  assert.equal(inputs(last(1)).at(-1).text, "排队");
});

test("旧局迟到响应与旧操作不影响新局，重载同名聊天、切资料实例、退出均释放会话", async (t) => {
  const { service, game, agent, last, reloadChat, revise } = await fixture(t, setup, false);
  const oldGame = game();
  const old = last(0);
  assert.throws(() => service.start({ ...setup, ids: ["0", "0", "1"] }), /不同人物/);
  assert.equal(old.signal.aborted, false);
  assert.equal(game(), oldGame);
  service.start(setup);
  assert.equal(old.signal.aborted, true);
  assert.notEqual(game().id, oldGame.id);
  assert.throws(() => service.send({ type: "play_cards", cards: ["♦4"] }, 0, oldGame.id));
  old.reply(["say", { text: "迟到" }]);
  await setImmediate();
  assert.equal(game().table.events.length, 0);
  const current = last(0);
  reloadChat();
  assert.equal(current.signal.aborted, true);
  assert.equal(game(), undefined);
  assert.equal(agent(0), undefined);
  await setImmediate();
  service.start(setup);
  revise("other");
  assert.equal(game(), undefined);
  await setImmediate();
  service.start(setup);
  service.quit();
  assert.equal(game(), undefined);
  assert.equal(agent(0), undefined);
});

test("已说出口立即暂停并恢复，保留成功与取消的配对结果，不重放同批工具", async (t) => {
  const { game, agent, service, last, at, say } = await fixture(t);
  const release = service.subscribe(() => {
    if (game().table.events.length === 1) {
      release();
      service.pause();
      service.resume();
    }
  });
  last(0).reply(["say", { text: "已发送" }], ["say", { text: "不应生效" }]);
  await setImmediate();
  assert.equal(at(0).length, 1);
  assert.equal(game().table.events.length, 1);
  assert.equal(agent(0).state.messages.filter((m) => m.role === "toolResult").length, 2);
  say("下一句");
  await setImmediate();
  assert.deepEqual(
    results(last(0)).map((r) => r.isError),
    [false, true],
  );
  assert.equal(at(0).length, 2);
});

test("已出牌后查询断流只阻塞本席，下一家可继续，重试从查询结果恢复", async (t) => {
  const { game, last, service, at } = await fixture(t, { ...setup, human: 0 });
  last(2).reply(["play_cards", { cards: ["♦4"] }], ["get_game_state"]);
  await setImmediate();
  assert.equal(at(2).length, 2);
  last(2).fail("流中断", "error", "不完整");
  await setImmediate();
  assert.equal(service.getSnapshot().seats[2]!.phase, "failed");
  service.send({ type: "skip_turn" }, game().table.turnId, game().id);
  assert.equal(game().table.turn, 1);
  service.retrySeat(2);
  await setImmediate();
  assert.equal(results(last(2)).length, 2);
  assert.equal(inputs(last(2)).at(-1).type, "skip_turn");
  assert.doesNotMatch(JSON.stringify(last(2).messages), /不完整/);
  assert.equal(game().table.events.length, 2);
});

test("四席连续运行至有人出完，胜负与最后一手同时入账，同批后续工具和连接切换不影响结算", async (t) => {
  const { game, service, last, agent, requests, updateModel } = await fixture(t, {
    ...setup,
    human: null,
    ids: ["0", "1", "2", "3"],
  });
  const leader = 3;
  const hand = game().table.hands[leader]!;
  // 每次行动前其余席均先沉默，轮到首家自由出一张，其余三家都过。
  for (const card of hand) {
    for (const seat of [leader, 0, 1, 2]) {
      const previous = game().table.turnId;
      assert.equal(game().table.turn, seat);
      for (const other of [0, 1, 2, 3]) {
        if (other !== seat && agent(other).state.isStreaming) {
          last(other).reply();
        }
      }
      await setImmediate();
      const actor = last(seat);
      if (seat === leader) {
        const calls: Call[] = [["play_cards", { cards: [card] }]];
        if (card === hand.at(-1)) {
          calls.push(["say", { text: "不能庆祝" }]);
        }
        actor.reply(...calls);
      } else {
        actor.reply(["skip_turn"]);
      }
      await setImmediate();
      assert.equal(game().table.turnId, previous + 1);
      if (game().mode === "finished") {
        break;
      }
    }
  }
  assert.equal(game().mode, "finished");
  assert.equal(game().table.winner, leader);
  assert.equal(game().table.turn, null);
  assert.equal(game().table.events.length, 49);
  assert.equal(game().table.events.at(-1)?.type, "play_cards");
  const active = agent(leader);
  const count = requests.length;
  service.stopSeat(leader);
  service.resume();
  assert.equal(service.getSnapshot().seats[leader]?.phase, "idle");
  updateModel({ model: "其他" });
  await setImmediate();
  assert.equal(agent(leader), active);
  assert.equal(requests.length, count);
});

test("调试输入按大厅座次完整展示重建记录、房规、实体牌与万能牌声明", async (t) => {
  const { agent, service } = await fixture(t);
  const { inputText } = service.activityFor(0);
  const raw = agent(0).state.messages.find((m) => m.role === "user")!;
  const opening = JSON.parse(contentText(raw.content));
  const record = (body: object) => inputText({ ...raw, content: JSON.stringify(body) });
  const cards = ["♠3", "小王"];
  const play = { handType: "对子", cards, wildcards: { 小王: "♦3" }, seat: 0 };
  const events = [
    { time: "20:31:05", seq: 1, seat: 0, type: "say", text: "我先来" },
    { time: "20:31:05", seq: 2, ...play, type: "play_cards", remaining: 15, next: 1 },
    { time: "20:31:05", seq: 3, seat: 1, type: "skip_turn", cleared: false, next: 2 },
  ];
  const text = record({ ...opening, turn: 2, turnId: 3, target: play, events });
  for (const fact of [
    "1 座 甲",
    "人物资料甲-1",
    "顺时针出牌",
    "首手须带实体 ♦4",
    opening.hand.join(" "),
    "小王（代 ♦3）",
    "轮到 3 座，机会 #3",
  ]) {
    assert.ok(text.includes(fact));
  }
  for (const event of events) {
    assert.ok(text.includes(record(event)));
  }
  assert.match(
    record({ time: "20:31:05", type: "reminder", turn: 0, turnId: 9 }),
    /轮到 1 座，机会 #9/,
  );
  assert.match(record({ ...events[2], cleared: true }), /清台/);
});

test("非出牌席全部空闲才计时，随机只叫醒一席，沉默后重新等待，发言沿用广播", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: new Date(2026, 0, 1, 20, 31, 5) });
  const { last, requests, game, agent, service } = await fixture(t, { ...setup, human: null });
  const tick = async (ms: number) => {
    t.mock.timers.tick(ms);
    await setImmediate();
  };
  last(0).reply();
  await tick(0);
  await tick(20000);
  assert.equal(requests.length, 3);
  last(1).reply();
  await tick(0);
  await tick(14999);
  assert.equal(requests.length, 3);
  await tick(1);
  assert.equal(requests.length, 4);
  assert.deepEqual(inputs(last(1)).at(-1), { type: "idle", time: "20:31:40" });
  assert.equal(agent(2).peekQueuedMessages().length, 0);
  assert.deepEqual(game().table.events, []);
  await tick(20000);
  assert.equal(requests.length, 4);
  last(1).reply();
  await tick(0);
  await tick(15000);
  assert.equal(requests.length, 5);
  last(1).reply(["say", { text: "还在想？" }]);
  await tick(0);
  const [event] = game().table.events;
  assert.equal(event!.time, "20:32:15");
  assert.deepEqual(inputs(last(0)).at(-1), event);
  const own = agent(1).state.messages.find((m) => m.role === "toolResult")!;
  assert.ok(own.role === "toolResult");
  assert.deepEqual(JSON.parse(contentText(own.content)), event);
  assert.equal(game().table.turnId, 0);
  assert.equal(agent(2).peekQueuedMessages().length, 1);
  last(0).reply();
  await tick(0);
  service.stopSeat(2);
  await tick(30000);
  assert.equal(requests.length, 6);
});

test("真人离开牌桌、发言、暂停和换桌都会取消旧计时，停止的席位不参与抽选", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { service, requests, last, say } = await fixture(t);
  const wait = async (ms: number) => {
    t.mock.timers.tick(ms);
    await setImmediate();
  };
  last(0).reply();
  last(1).reply();
  await wait(0);
  await wait(20000);
  service.setTableVisible(true);
  await wait(10000);
  service.setTableVisible(false);
  await wait(20000);
  assert.equal(requests.length, 2);
  service.setTableVisible(true);
  await wait(10000);
  say("我再想想");
  await wait(0);
  assert.equal(requests.length, 4);
  last(0).reply();
  last(1).reply();
  await wait(0);
  await wait(10000);
  assert.equal(requests.length, 4);
  service.pause();
  await wait(20000);
  assert.equal(requests.length, 4);
  service.stopSeat(1);
  service.resume();
  await wait(15000);
  assert.equal(requests.length, 5);
  assert.equal(inputs(last(0)).at(-1).type, "idle");
  last(0).reply();
  await wait(0);
  service.start(setup);
  await wait(20000);
  assert.equal(requests.length, 7);
  assert.equal(service.getSnapshot().seats[0]!.queued, 0);
});

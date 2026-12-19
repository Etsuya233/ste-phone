import type { GameAgentOptions } from "../settings/public.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { appData } from "../../../tests/fixtures/app-data.ts";
import { createStAiTransport } from "../../infrastructure/host/ai-transport.ts";
import { MindReaderService } from "./game-service.ts";
import { inspectGame } from "./mind-reader.ts";

const setup = { playerId: "p", partnerId: "a", category: "不限范围", secret: "保密内容" } as const;
const model = {
  id: "test",
  name: "游戏",
  model: "preview",
  baseUrl: "http://localhost/v1",
  apiKey: "",
  customHeaders: {},
};
function textReply(content = "好的") {
  return new Response(
    "data: " +
      JSON.stringify({ choices: [{ delta: { content }, finish_reason: "stop" }] }) +
      "\n\ndata: [DONE]\n\n",
  );
}
function tools(...calls: [string, string?][]) {
  const delta = {
    content: "混合回复的正文",
    tool_calls: calls.map(([name, text], index) => ({
      index,
      id: name + "-" + index,
      type: "function",
      function: { name, arguments: JSON.stringify({ text }) },
    })),
  };
  return new Response(
    "data: " +
      JSON.stringify({ choices: [{ delta, finish_reason: "tool_calls" }] }) +
      "\n\ndata: [DONE]\n\n",
  );
}

function fixture(preference: string | null = model.id, profileText = "查询才能拿到的资料") {
  const other = { ...model, id: "default", name: "按次计费", model: "other-model" };
  let connections = [other, model];
  let connectionsChanged = () => {};
  let options: GameAgentOptions = {
    requestLimit: null,
    maxTokens: null,
    retries: 3,
    retrySeconds: 0,
  };
  const preferenceListeners = new Set<() => void>();
  const preferenceChanged = () => preferenceListeners.forEach((listener) => listener());
  const prompts: string[] = [];
  let current = { id: "A", name: "A" };
  let changed = () => {};
  let modelReply = async () => textReply();
  let override: string | null = null;
  let storyTools = true;
  let revision = 0;
  let refresh = () => {};
  const source = appData({});
  const service = new MindReaderService({
    appId: "mind-reader",
    chat: {
      getSnapshot: () => current,
      subscribe: (fn) => {
        changed = fn;
        return () => {};
      },
    },
    connections: {
      getSnapshot: () => ({ defaultModelConnectionId: other.id, connections }),
      subscribe: (fn) => {
        connectionsChanged = fn;
        return () => {};
      },
      getConnection: (id) => connections.find((item) => item.id === id)!,
    },
    modelPreference: {
      getSnapshot: () => preference,
      getOverride: () => override,
      setOverride(_, id) {
        override = id;
        preferenceChanged();
      },
      mindReaderStoryTools: () => storyTools,
      setMindReaderStoryTools(enabled) {
        storyTools = enabled;
        preferenceChanged();
      },
      getAgentOptions: () => options,
      setAgentOptions(change) {
        options = { ...options, ...change };
        preferenceChanged();
      },
      subscribe(fn) {
        preferenceListeners.add(fn);
        return () => preferenceListeners.delete(fn);
      },
      select(id) {
        preference = id;
        preferenceChanged();
      },
    },
    transport: createStAiTransport(() => ({}), {
      log() {},
      async fetchImpl(_, options) {
        prompts.push(String(options?.body));
        return modelReply();
      },
    }),
    data: appData({
      getSnapshot: () => ({ ...source.getSnapshot(), characterRevision: revision }),
      subscribe(fn) {
        refresh = fn;
        return () => {};
      },
      readCharacters: async () => [
        { name: "甲", id: "p", profileText: "玩家" },
        { name: "乙", id: "a", profileText },
      ],
      readRelationships: async () => [],
    }),
  });
  service.open();
  return {
    service,
    prompts,
    refreshPeople(text = profileText) {
      profileText = text;
      revision++;
      refresh();
    },
    storyTools(enabled: boolean) {
      storyTools = enabled;
      preferenceChanged();
    },
    changeUrl(baseUrl: string) {
      connections = [other, { ...model, baseUrl }];
      connectionsChanged();
    },
    removeGameModel() {
      connections = [other];
      connectionsChanged();
    },
    changeChat(chat: string) {
      current = { id: chat, name: chat };
      changed();
    },
    respond(...responses: Response[]) {
      modelReply = async () => responses.shift()!;
    },
    onRequest(fn: typeof modelReply) {
      modelReply = fn;
    },
  };
}

async function idle(service: MindReaderService) {
  const busy = () => ["thinking", "loading"].includes(service.getSnapshot().phase);
  if (!busy()) {
    return;
  }
  await new Promise<void>((resolve) => {
    const unsubscribe = service.subscribe(() => {
      if (!busy()) {
        unsubscribe();
        resolve();
      }
    });
  });
}

test("同批查询、发言和猜测逐个生效，判定后用原对话继续聊天，再开局清空消息和记录", async () => {
  const f = fixture();
  const { service, prompts } = f;
  await idle(service);
  f.respond(
    tools(["say", "让我想想"], ["get_participants"], ["guess", "猫"]),
    textReply("有点把握"),
    textReply("猜中了！"),
    textReply("下次再玩"),
    textReply("新一局"),
  );
  service.start(setup);
  await idle(service);
  assert.equal(service.getSnapshot().error, undefined);
  const first = JSON.parse(prompts[0]!);
  assert.equal(first.tool_choice, "auto");
  assert.equal(first.max_tokens, undefined);
  assert.doesNotMatch(prompts[0]!, /查询才能拿到的资料|保密内容/);
  const next = JSON.parse(prompts[1]!);
  assert.deepEqual(
    next.messages.slice(-3).map((m: { tool_call_id: string }) => m.tool_call_id),
    ["say-0", "get_participants-1", "guess-2"],
  );
  assert.match(next.messages.at(-2).content, /查询才能拿到的资料/);
  assert.deepEqual(
    service.getSnapshot().game?.events.map((e) => e.text),
    ["让我想想", "猫", "有点把握"],
  );
  const steps = service.activity.getSnapshot()[0]!.steps;
  assert.deepEqual(
    steps.map((s) => s.kind),
    ["request", "tool", "event", "tool", "tool", "event", "request", "event"],
  );
  assert.ok(steps.every((s) => s.status === "completed"));
  service.send({ type: "verdict", text: "猜对了" });
  await idle(service);
  assert.equal(service.getSnapshot().game?.result, "lost");
  const later = JSON.parse(prompts[2]!);
  assert.deepEqual(later.messages.slice(0, next.messages.length), next.messages);
  assert.deepEqual(JSON.parse(later.messages.at(-1).content).events, [
    { type: "verdict", text: "猜对了" },
  ]);
  service.send({ type: "chat", text: "恭喜你！" });
  await idle(service);
  assert.equal(service.getSnapshot().game?.events.at(-1)?.text, "下次再玩");
  assert.doesNotMatch(
    prompts.join("") + JSON.stringify(service.activity.getSnapshot()),
    /保密内容/,
  );
  service.start(setup);
  await idle(service);
  assert.doesNotMatch(prompts[4]!, /恭喜你|查询才能拿到的资料|让我想想/);
  assert.equal(service.activity.getSnapshot().length, 1);
});

test("先成功的提问保留，后续无效动作和参数错误交给模型纠正", async () => {
  const f = fixture();
  await idle(f.service);
  f.respond(
    tools(["question", "是动物吗？"], ["question", "有毛吗？"], ["say"]),
    tools(["say", "先回答这一题吧"]),
    textReply("我等你。"),
  );
  f.service.start(setup);
  await idle(f.service);
  assert.equal(f.prompts.length, 3);
  assert.match(f.prompts[1]!, /上一题还没有回答/);
  const steps = f.service.activity.getSnapshot()[0]!.steps.filter((s) => s.kind === "tool");
  assert.deepEqual(
    steps.map((s) => s.status),
    ["completed", "failed", "failed", "completed"],
  );
  const game = f.service.getSnapshot().game!;
  assert.deepEqual(
    game.events.map((e) => e.text),
    ["是动物吗？", "先回答这一题吧", "我等你。"],
  );
  assert.equal(inspectGame(game).questions, 1);
});

test("聊天无需等待定时器，模型失败后继续复用已送达的输入", async (t) => {
  const { service, prompts, respond } = fixture();
  await idle(service);
  service.preferences.setAgentOptions({ retries: 0 });
  respond(textReply("开始吧"), new Response("busy", { status: 503 }), textReply("明白了"));
  service.start(setup);
  await idle(service);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  service.send({ type: "chat", text: "它喜欢鱼" });
  await setImmediate();
  assert.equal(prompts.length, 2);
  await idle(service);
  assert.equal(service.getSnapshot().phase, "failed");
  service.retry();
  await idle(service);
  assert.equal(prompts[2], prompts[1]);
  assert.equal(service.getSnapshot().phase, "idle");
});

test("Pi 接收输入时停止，继续后同一条玩家消息只出现一次", async () => {
  const { service, prompts, respond } = fixture();
  await idle(service);
  respond(textReply("开始吧"), textReply("知道了"));
  service.start(setup);
  await idle(service);
  service.send({ type: "chat", text: "它住在森林里" });
  // 让排队的回复进入 Pi，在模型请求发出前停止。
  await Promise.resolve();
  service.stop();
  service.retry();
  await idle(service);
  assert.equal(prompts.at(-1)!.match(/它住在森林里/g)?.length, 1);
});

test("连续输入在送达 Pi 前被停止，继续时按顺序补发，保留待答题", async () => {
  const { service, prompts, respond } = fixture();
  await idle(service);
  respond(
    tools(["question", "是动物吗？"]),
    textReply("你说呢"),
    textReply("知道了"),
    textReply("好"),
  );
  service.start(setup);
  await idle(service);
  service.send({ type: "chat", text: "第一句" });
  service.send({ type: "chat", text: "第二句" });
  service.stop();
  assert.equal(service.getSnapshot().phase, "paused");
  service.retry();
  await idle(service);
  assert.equal(prompts.length, 3);
  assert.deepEqual(
    JSON.parse(JSON.parse(prompts[2]!).messages.at(-1).content).events.map(
      (e: { text: string }) => e.text,
    ),
    ["第一句", "第二句"],
  );
  assert.equal(inspectGame(service.getSnapshot().game!).pending?.text, "是动物吗？");
  service.send({ type: "answer", text: "部分符合" });
  await idle(service);
  assert.equal(prompts[3]!.match(/第一句/g)?.length, 1);
  assert.equal(inspectGame(service.getSnapshot().game!).pending, undefined);
});

test("工具执行中插话，已说的话保留，未执行的猜测在 Pi 中有取消结果", async () => {
  const { service, prompts, respond } = fixture();
  await idle(service);
  respond(tools(["say", "我想好了"], ["guess", "猫"]), textReply("再想想"));
  const unsubscribe = service.subscribe(() => {
    if (service.getSnapshot().game?.events.at(-1)?.type === "say") {
      unsubscribe();
      service.send({ type: "chat", text: "等等！" });
    }
  });
  service.start(setup);
  await idle(service);
  const game = service.getSnapshot().game!;
  assert.deepEqual(
    game.events.map((e) => e.text),
    ["我想好了", "等等！", "再想想"],
  );
  assert.equal(inspectGame(game).guesses, 0);
  const messages = JSON.parse(prompts[1]!).messages;
  assert.equal(messages.at(-2).tool_call_id, "guess-1");
  assert.match(messages.at(-2).content, /aborted/i);
  assert.deepEqual(JSON.parse(messages.at(-1).content).events, [{ type: "chat", text: "等等！" }]);
  assert.equal(service.activity.getSnapshot()[0]!.status, "cancelled");
});

test("生成工具参数时停止，手动继续复用请求，不发送半截参数", async () => {
  const { service, prompts, onRequest } = fixture();
  await idle(service);
  const firstChunk = Promise.withResolvers<void>();
  let active: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      active = controller;
    },
  });
  onRequest(async () => (prompts.length === 1 ? new Response(stream) : textReply("重新考虑")));
  service.activity.subscribe(() => {
    const step = service.activity.getSnapshot()[0]?.steps[0];
    if (step?.kind === "request" && step.content.length) {
      firstChunk.resolve();
    }
  });
  service.start(setup);
  const frame = (delta: unknown) =>
    new TextEncoder().encode(
      "data: " + JSON.stringify({ choices: [{ delta, finish_reason: null }] }) + "\n\n",
    );
  active!.enqueue(
    frame({
      tool_calls: [
        {
          index: 0,
          id: "guess-1",
          type: "function",
          function: { name: "guess", arguments: '{"text":"半截猜测' },
        },
      ],
    }),
  );
  active!.enqueue(frame({ content: "未完成" }));
  await firstChunk.promise;
  service.stop();
  assert.equal(service.getSnapshot().game?.events.length, 0);
  service.retry();
  await idle(service);
  assert.equal(prompts.length, 2);
  assert.equal(prompts[0], prompts[1]);
  assert.deepEqual(service.getSnapshot().game?.events, [{ type: "say", text: "重新考虑" }]);
});

test("达到本轮请求上限保留已执行工具，手动继续从工具结果开始", async () => {
  const { service, respond, prompts } = fixture();
  await idle(service);
  service.preferences.setAgentOptions({ requestLimit: 1 });
  respond(tools(["say", "开场"]), textReply("好了"));
  service.start(setup);
  await idle(service);
  assert.match(service.getSnapshot().error!, /达到上限/);
  assert.equal(prompts.length, 1);
  service.retry();
  await idle(service);
  assert.equal(JSON.parse(prompts[1]!).messages.at(-1).role, "tool");
  assert.deepEqual(
    service.getSnapshot().game?.events.map((e) => e.text),
    ["开场", "好了"],
  );
});

test("重试关闭时直接报告上游原因，重试设置变化不清空会话", async () => {
  const { service, respond, prompts } = fixture();
  await idle(service);
  service.preferences.setAgentOptions({ retries: 0 });
  respond(
    tools(["get_participants"]),
    new Response("上游暂时不可用", { status: 503 }),
    textReply("继续"),
  );
  service.start(setup);
  await idle(service);
  assert.match(service.getSnapshot().error!, /上游暂时不可用/);
  assert.equal(prompts.length, 2);
  service.preferences.setAgentOptions({ retries: 1 });
  service.retry();
  await idle(service);
  assert.equal(prompts[1], prompts[2]);
  assert.match(prompts[2]!, /查询才能拿到的资料/);
});

test("连续失败按配置固定间隔重试，停止后不再发送请求", async (t) => {
  const f = fixture();
  await idle(f.service);
  f.service.preferences.setAgentOptions({ retrySeconds: 2 });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const failure = Promise.withResolvers<void>();
  f.service.activity.subscribe(() => {
    if (f.service.activity.getSnapshot()[0]?.steps[0]?.status === "failed") {
      failure.resolve();
    }
  });
  f.onRequest(async () => new Response("busy", { status: 503 }));
  f.service.start(setup);
  await failure.promise;
  await setImmediate();
  t.mock.timers.tick(1999);
  await setImmediate();
  assert.equal(f.prompts.length, 1);
  t.mock.timers.tick(1);
  await setImmediate();
  assert.equal(f.prompts.length, 2);
  t.mock.timers.tick(2000);
  await setImmediate();
  assert.equal(f.prompts.length, 3);
  f.service.stop();
  t.mock.timers.tick(5000);
  await setImmediate();
  assert.equal(f.prompts.length, 3);
  assert.equal(f.service.activity.getSnapshot()[0]?.status, "cancelled");
});

test("修改地址中止旧请求，继续时只传公开局面，关闭查询后新 Agent 没有剧情工具", async () => {
  const f = fixture();
  const { service, prompts } = f;
  await idle(service);
  const late = Promise.withResolvers<Response>();
  const waiting = Promise.withResolvers<void>();
  f.onRequest(async () => {
    if (prompts.length === 1) {
      return tools(["get_participants"], ["question", "喜欢阳光吗？"]);
    }
    if (prompts.length === 2) {
      waiting.resolve();
      return late.promise;
    }
    return textReply("明白了");
  });
  service.start(setup);
  await waiting.promise;
  f.changeUrl("https://new.example.com/v1");
  assert.equal(service.getSnapshot().phase, "paused");
  service.retry();
  late.resolve(textReply("过时回复"));
  await idle(service);
  assert.equal(prompts.length, 3);
  assert.match(prompts[2]!, /喜欢阳光吗/);
  assert.doesNotMatch(prompts[2]!, /查询才能拿到的资料|过时回复|保密内容/);
  assert.equal(service.getSnapshot().game?.events.length, 2);
  f.storyTools(false);
  service.send({ type: "answer", text: "是" });
  await idle(service);
  const request = JSON.parse(prompts[3]!);
  assert.deepEqual(
    request.tools.map((t: { function: { name: string } }) => t.function.name).sort(),
    ["expression", "guess", "question", "requestHint", "resign", "say"],
  );
  assert.deepEqual(
    JSON.parse(request.messages.at(-1).content).events.map((e: { text: string }) => e.text),
    ["喜欢阳光吗？", "明白了", "是"],
  );
});

test("没有明确模型时不使用手机默认连接，删除独立连接也不自动回退", async () => {
  const f = fixture(null);
  await idle(f.service);
  assert.throws(() => f.service.start(setup), /选择 API/);
  f.service.preferences.select("default");
  f.service.selectModel("test");
  f.removeGameModel();
  assert.equal(f.service.getSnapshot().models.missing, true);
  assert.throws(() => f.service.start(setup), /选择 API/);
  f.service.selectModel(null);
  f.service.start(setup);
  await idle(f.service);
  assert.equal(JSON.parse(f.prompts[0]!).model, "other-model");
});

test("同一资料实例刷新名单和查询，不清空已有消息或打断当前对话", async () => {
  const f = fixture();
  const { service, prompts } = f;
  await idle(service);
  f.respond(
    tools(["get_participants"], ["question", "第一题"]),
    textReply(),
    tools(["get_participants"]),
    textReply(),
  );
  service.start(setup);
  await idle(service);
  f.refreshPeople("刷新后的资料");
  await setImmediate();
  service.send({ type: "answer", text: "是" });
  await idle(service);
  assert.match(prompts[3]!, /刷新后的资料/);
  assert.match(prompts[3]!, /查询才能拿到的资料/);
  assert.equal(service.activity.getSnapshot().length, 2);
});

test("返回游戏中心再打开不请求模型，切换聊天、退出均释放对话，迟到回复不能进入新局", async () => {
  const f = fixture();
  const { service, prompts } = f;
  await idle(service);
  const waiting = Promise.withResolvers<void>();
  const late = Promise.withResolvers<Response>();
  f.onRequest(async () => {
    if (prompts.length === 1) {
      waiting.resolve();
      return late.promise;
    }
    return textReply("新局");
  });
  service.start(setup);
  await waiting.promise;
  service.launch();
  service.open();
  assert.equal(prompts.length, 1);
  assert.equal(service.getSnapshot().phase, "thinking");
  f.changeChat("B");
  await idle(service);
  f.changeChat("A");
  await idle(service);
  assert.equal(service.getSnapshot().game, undefined);
  assert.deepEqual(service.activity.getSnapshot(), []);
  service.start(setup);
  late.resolve(tools(["guess", "旧猜测"]));
  await idle(service);
  assert.deepEqual(
    service.getSnapshot().game?.events.map((e) => e.text),
    ["新局"],
  );
  service.quit();
  service.open();
  await idle(service);
  assert.equal(service.getSnapshot().game, undefined);
  assert.deepEqual(service.activity.getSnapshot(), []);
});

test("角色认输后仍可发言，玩家认输也能收到角色回应", async () => {
  const { service, respond } = fixture();
  await idle(service);
  respond(
    tools(["resign"], ["say", "我认输了"]),
    textReply("答案是什么？"),
    textReply("开始吧"),
    textReply("下次加油"),
  );
  service.start(setup);
  await idle(service);
  assert.equal(service.getSnapshot().game?.result, "partnerResigned");
  assert.deepEqual(service.getSnapshot().game?.events, [
    { type: "resign" },
    { type: "say", text: "我认输了" },
    { type: "say", text: "答案是什么？" },
  ]);
  service.start(setup);
  await idle(service);
  service.resign();
  await idle(service);
  assert.equal(service.getSnapshot().game?.result, "resigned");
  assert.equal(service.getSnapshot().game?.events.at(-1)?.text, "下次加油");
});

test("前次请求失败后玩家认输，停止再继续也会把新胜负交给模型", async () => {
  const { service, respond, prompts } = fixture();
  await idle(service);
  service.preferences.setAgentOptions({ retries: 0 });
  respond(new Response("busy", { status: 503 }), textReply("下次再来吧"));
  service.start(setup);
  await idle(service);
  service.resign();
  service.stop();
  service.retry();
  await idle(service);
  const last = JSON.parse(JSON.parse(prompts[1]!).messages.at(-1).content);
  assert.equal(last.result, "resigned");
  assert.deepEqual(last.events, [{ type: "playerResign" }]);
  assert.equal(service.getSnapshot().game?.events.at(-1)?.text, "下次再来吧");
});

test("ST 重新打开同名聊天也结束原会话", async () => {
  const { service, changeChat } = fixture();
  await idle(service);
  service.start(setup);
  await idle(service);
  changeChat("A");
  await idle(service);
  assert.equal(service.getSnapshot().game, undefined);
  assert.deepEqual(service.activity.getSnapshot(), []);
});

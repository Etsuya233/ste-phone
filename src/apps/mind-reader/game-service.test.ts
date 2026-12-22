import type { GameAgentOptions, MindReaderChatMode } from "../settings/public.ts";
import { IDBFactory } from "fake-indexeddb";
import { createMindReaderStorage } from "../../infrastructure/browser/mind-reader-storage.ts";
import type { GameStorage } from "./game-save.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { normalizeContext, createAssistantMessageEventStream } from "@earendil-works/pi-ai";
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
function textReply(content = "好的", finish_reason = "stop") {
  return new Response(
    "data: " +
      JSON.stringify({ choices: [{ delta: { content }, finish_reason }] }) +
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

function fixture(
  preference: string | null = model.id,
  profileText = "查询才能拿到的资料",
  storage: GameStorage = createMindReaderStorage(new IDBFactory()),
) {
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
  let chatMode: MindReaderChatMode = "interrupt";
  let space = "space-1";
  let revision = 0;
  let refresh = () => {};
  const source = appData({});
  const service = new MindReaderService({
    appId: "mind-reader",
    storage,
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
      mindReaderChatMode: () => chatMode,
      setMindReaderChatMode(mode) {
        chatMode = mode;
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
      identity: async () => ({
        sourceId: "memory",
        scopeId: "instance",
        stableScopeId: space,
        name: "剧情",
        schemaVersion: 1,
        schemaKey: "schema",
        databaseKey: "db",
      }),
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
    updateConnection(change: Partial<typeof model>) {
      connections = [other, { ...model, ...change }];
      connectionsChanged();
    },
    removeGameModel() {
      connections = [other];
      connectionsChanged();
    },
    changeSpace(next: string) {
      space = next;
      revision++;
      refresh();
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
    tools(["say", "下次再玩"]),
    textReply(),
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
    ["让我想想", "猫"],
  );
  const agent = service.activity.getSnapshot()!;
  assert.deepEqual(
    agent.state.messages.map((m) => m.role),
    ["system", "user", "assistant", "toolResult", "toolResult", "toolResult", "assistant"],
  );
  service.send({ type: "verdict", text: "猜对了" });
  await idle(service);
  assert.equal(service.getSnapshot().game?.result, "lost");
  const later = JSON.parse(prompts[2]!);
  assert.deepEqual(later.messages.slice(0, next.messages.length), next.messages);
  assert.deepEqual(JSON.parse(later.messages.at(-1).content), { type: "verdict", text: "猜对了" });
  service.send({ type: "chat", text: "恭喜你！" });
  await idle(service);
  assert.equal(service.getSnapshot().game?.events.at(-1)?.text, "下次再玩");
  assert.doesNotMatch(prompts.join("") + JSON.stringify(agent.state.messages), /保密内容/);
  service.start(setup);
  await idle(service);
  assert.doesNotMatch(prompts[5]!, /恭喜你|查询才能拿到的资料|让我想想/);
  assert.notEqual(service.activity.getSnapshot(), agent);
  assert.ok(agent.sessionId);
  assert.notEqual(service.activity.getSnapshot()!.sessionId, agent.sessionId);
});

test("独白与发言按调用顺序展示，括号台词原样保留，普通正文只留在 Pi 历史", async () => {
  const { service, respond, prompts } = fixture();
  await idle(service);
  respond(
    tools(["thought", "这……是我吧……"], ["say", "（挑眉）"], ["say", "你猜呢？"]),
    textReply("等待玩家回应。"),
  );
  service.start(setup);
  await idle(service);
  assert.equal(service.getSnapshot().phase, "idle");
  assert.equal(prompts.length, 2);
  assert.deepEqual(service.getSnapshot().game!.events, [
    { type: "thought", text: "这……是我吧……" },
    { type: "say", text: "（挑眉）" },
    { type: "say", text: "你猜呢？" },
  ]);
  assert.match(
    JSON.stringify(service.activity.getSnapshot()!.state.messages.at(-1)),
    /等待玩家回应/,
  );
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
  const results = f.service.activity
    .getSnapshot()!
    .state.messages.filter((m) => m.role === "toolResult");
  assert.deepEqual(
    results.map((m) => m.isError),
    [false, true, true, false],
  );
  const game = f.service.getSnapshot().game!;
  assert.deepEqual(
    game.events.map((e) => e.text),
    ["是动物吗？", "先回答这一题吧"],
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

test("Pi 已收到完整正文时停止，只保留 Agent 记录且继续不会重复生成", async () => {
  const { service, prompts } = fixture();
  await idle(service);
  service.start(setup);
  const agent = service.activity.getSnapshot()!;
  const unsubscribe = agent.subscribe((event) => {
    if (event.type === "message_end" && event.message.role === "assistant") {
      unsubscribe();
      service.stop();
    }
  });
  await agent.waitForIdle();
  assert.equal(service.getSnapshot().phase, "paused");
  service.retry();
  await idle(service);
  assert.deepEqual(service.getSnapshot().game!.events, []);
  assert.match(JSON.stringify(agent.state.messages.at(-1)), /好的/);
  assert.equal(prompts.length, 1);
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
    JSON.parse(prompts[2]!)
      .messages.slice(-2)
      .map((m: { content: string }) => JSON.parse(m.content).text),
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
  respond(tools(["say", "我想好了"], ["guess", "猫"]), tools(["thought", "再想想"]), textReply());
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
  assert.deepEqual(JSON.parse(messages.at(-1).content), { type: "chat", text: "等等！" });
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
  onRequest(async () =>
    prompts.length === 1
      ? new Response(stream)
      : prompts.length === 2
        ? tools(["say", "重新考虑"])
        : textReply(),
  );
  service.start(setup);
  service.activity.getSnapshot()!.subscribe((event) => {
    if (event.type === "message_update") {
      firstChunk.resolve();
    }
  });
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
  assert.equal(prompts.length, 3);
  assert.equal(prompts[0], prompts[1]);
  assert.deepEqual(service.getSnapshot().game?.events, [{ type: "say", text: "重新考虑" }]);
});

test("旧请求上限不再截断工具循环", async () => {
  const { service, respond, prompts } = fixture();
  await idle(service);
  service.preferences.setAgentOptions({ requestLimit: 1 });
  respond(tools(["say", "开场"]), textReply("好了"));
  service.start(setup);
  await idle(service);
  assert.equal(service.getSnapshot().phase, "idle");
  assert.equal(prompts.length, 2);
  assert.deepEqual(
    service.getSnapshot().game!.events.map((e) => e.text),
    ["开场"],
  );
});

test("新手机实例还原完整 Pi 历史和封存答案，继续提问沿用剧情资料和工具结果", async () => {
  const db = new IDBFactory();
  const first = fixture(undefined, undefined, createMindReaderStorage(db));
  await idle(first.service);
  first.updateConnection({
    apiKey: "密钥不入库",
    customHeaders: { Authorization: "请求头不入库" },
  });
  first.respond(
    tools(["thought", "这……是我吧……"], ["get_participants"], ["question", "能在陆地上生活吗？"]),
    textReply("你说呢"),
  );
  first.service.start(setup);
  await idle(first.service);
  const messages = first.service.activity.getSnapshot()!.state.messages;
  const sessionId = first.service.activity.getSnapshot()!.sessionId;
  assert.ok(sessionId);
  const game = first.service.getSnapshot().game;
  first.service.quit();

  const storage = createMindReaderStorage(db);
  const saved = await storage.load(JSON.stringify(["A", "memory", "space-1"]));
  assert.doesNotMatch(JSON.stringify(saved), /密钥不入库|请求头不入库/);
  const second = fixture(undefined, "最新资料", storage);
  const { service, prompts } = second;
  await idle(service);
  assert.equal(service.getSnapshot().phase, "idle");
  assert.deepEqual(service.getSnapshot().game, game);
  assert.deepEqual(service.activity.getSnapshot()!.state.messages, structuredClone(messages));
  assert.equal(service.activity.getSnapshot()!.sessionId, sessionId);
  assert.equal(prompts.length, 0);
  service.send({ type: "answer", text: "部分符合" });
  await idle(service);
  assert.match(prompts[0]!, /查询才能拿到的资料/);
  assert.match(prompts[0]!, /能在陆地上生活吗/);
  assert.doesNotMatch(prompts[0]!, /保密内容|最新资料/);
  assert.equal(prompts[0]!.match(/部分符合/g)?.length, 1);
  assert.equal(inspectGame(service.getSnapshot().game!).questions, 1);
});

test("生成时退出后两条待送达插话仍在队列，点继续才按原顺序提交一次", async () => {
  const f = fixture();
  const { service, prompts } = f;
  await idle(service);
  const started = Promise.withResolvers<void>();
  const late = Promise.withResolvers<Response>();
  f.onRequest(async () => {
    if (prompts.length === 1) {
      started.resolve();
      return late.promise;
    }
    return prompts.length === 2 ? tools(["say", "收到"]) : textReply();
  });
  service.preferences.setMindReaderChatMode("steer");
  service.start(setup);
  await started.promise;
  service.send({ type: "chat", text: "第一条提示" });
  service.send({ type: "chat", text: "第二条提示" });
  service.quit();
  service.open();
  await idle(service);
  assert.equal(prompts.length, 1);
  assert.equal(service.getSnapshot().phase, "paused");
  assert.equal(service.activity.getSnapshot()?.peekQueuedMessages().length, 2);
  service.retry();
  late.resolve(textReply("迟到的旧消息"));
  await idle(service);
  assert.equal(prompts.length, 3);
  assert.deepEqual(prompts[1]!.match(/第.条提示/g), ["第一条提示", "第二条提示"]);
  assert.deepEqual(
    service.getSnapshot().game?.events.map((e) => e.text),
    ["第一条提示", "第二条提示", "收到"],
  );
  f.changeChat("A");
  await idle(service);
  assert.equal(service.activity.getSnapshot()?.peekQueuedMessages().length, 0);
  assert.equal(service.getSnapshot().phase, "idle");
});

test("从一批工具中途的存档恢复，保留已生效的提问，剩余工具收到取消结果", async () => {
  const storage = createMindReaderStorage(new IDBFactory());
  let cut = false;
  const f = fixture(undefined, undefined, {
    load: storage.load,
    async save(key, saved) {
      if (!cut) {
        cut = saved?.conversation?.messages.at(-1)?.role === "toolResult";
        if (cut && saved?.conversation) {
          assert.equal(saved.conversation.messages[0]?.role, "user");
          delete saved.conversation.sessionId;
          saved.conversation.messages = normalizeContext({
            systemPrompt: "OLD_RULE",
            messages: saved.conversation.messages,
          }).messages;
        }
        await storage.save(key, saved);
      }
    },
  });
  await idle(f.service);
  f.respond(
    tools(["question", "第一问"], ["say", "还没说的话"], ["get_participants"]),
    textReply(),
  );
  f.service.start(setup);
  await idle(f.service);
  assert.ok(cut);
  const { service, prompts } = fixture(undefined, undefined, storage);
  await idle(service);
  assert.equal(service.getSnapshot().phase, "paused");
  assert.deepEqual(service.getSnapshot().game!.events, [{ type: "question", text: "第一问" }]);
  const results = service.activity
    .getSnapshot()!
    .state.messages.filter((m) => m.role === "toolResult");
  assert.deepEqual(
    results.map((m) => [m.toolCallId, m.isError]),
    [
      ["question-0", false],
      ["say-1", true],
      ["get_participants-2", true],
    ],
  );
  service.retry();
  await idle(service);
  assert.equal(prompts.length, 1);
  assert.doesNotMatch(prompts[0]!, /OLD_RULE/);
  const restoredId = service.activity.getSnapshot()!.sessionId;
  assert.ok(restoredId);
  const saved = await storage.load(JSON.stringify(["A", "memory", "space-1"]));
  assert.equal(saved?.conversation?.sessionId, restoredId);
  assert.match(JSON.parse(prompts[0]!).messages[0].content, /say/);
  assert.equal(prompts[0]!.match(/Operation aborted/g)?.length, 2);
  assert.equal(inspectGame(service.getSnapshot().game!).questions, 1);
  assert.deepEqual(
    service.getSnapshot().game!.events.map((e) => e.text),
    ["第一问"],
  );
});

test("同一聊天的不同资料空间互不覆盖，结局和后续聊天一直保留到清除或开新局", async () => {
  const f = fixture();
  const { service } = f;
  await idle(service);
  service.start(setup);
  await idle(service);
  service.send({ type: "playerResign" });
  await idle(service);
  service.send({ type: "chat", text: "聊聊刚才的游戏" });
  await idle(service);
  const ended = service.getSnapshot().game;
  f.changeSpace("space-2");
  await service.reload();
  assert.equal(service.getSnapshot().game, undefined);
  service.start({ ...setup, secret: "另一个空间" });
  await idle(service);
  f.changeSpace("space-1");
  await service.reload();
  assert.deepEqual(service.getSnapshot().game, ended);
  service.start({ ...setup, secret: "新一局" });
  await idle(service);
  f.changeChat("A");
  await idle(service);
  assert.equal(service.getSnapshot().game?.secret, "新一局");
  assert.equal(service.getSnapshot().game?.events.length, 0);
  service.clearGame();
  f.changeChat("A");
  await idle(service);
  assert.equal(service.getSnapshot().game, undefined);
  assert.equal(service.activity.getSnapshot(), undefined);
  f.changeSpace("space-2");
  await service.reload();
  assert.equal(service.getSnapshot().game?.secret, "另一个空间");
});

test("退出后更改连接地址或禁用剧情工具时只还原对局，下一条输入从公开记录重建", async () => {
  for (const change of ["address", "tools"]) {
    const f = fixture();
    const { service, prompts } = f;
    await idle(service);
    f.respond(tools(["get_participants"], ["question", "还在吗？"]), textReply(), textReply());
    service.start(setup);
    await idle(service);
    service.quit();
    if (change === "address") {
      f.updateConnection({ baseUrl: "http://changed/v1" });
    } else {
      f.storyTools(false);
    }
    service.open();
    await idle(service);
    assert.equal(service.activity.getSnapshot(), undefined);
    assert.equal(prompts.length, 2);
    service.send({ type: "answer", text: "是" });
    await idle(service);
    assert.match(prompts[2]!, /还在吗/);
    assert.doesNotMatch(prompts[2]!, /查询才能拿到的资料|保密内容/);
  }
});

test("已送达的插话随 Pi 消息恢复，不与等待队列重复，刷新后不带未完成输出", async () => {
  const f = fixture();
  const { service, prompts } = f;
  await idle(service);
  service.start(setup);
  await idle(service);
  const started = Promise.withResolvers<void>();
  const late = Promise.withResolvers<Response>();
  f.onRequest(async () => {
    if (prompts.length === 2) {
      started.resolve();
      return late.promise;
    }
    return prompts.length === 3 ? tools(["say", "已接续"]) : textReply();
  });
  service.send({ type: "chat", text: "三条腿" });
  await started.promise;
  service.quit();
  service.open();
  await idle(service);
  const restored = service.activity.getSnapshot()!;
  assert.equal(restored.state.messages.at(-1)?.role, "user");
  assert.equal(restored.peekQueuedMessages().length, 0);
  assert.equal(service.getSnapshot().phase, "paused");
  assert.equal(prompts.length, 2);
  service.retry();
  late.resolve(textReply("旧回复"));
  await idle(service);
  assert.equal(prompts[2], prompts[1]);
  assert.equal(prompts[2]?.match(/三条腿/g)?.length, 1);
  assert.equal(service.getSnapshot().game?.events.at(-1)?.text, "已接续");
});

test("存档写入失败不打断对局，手动重试后可以重新打开完整记录", async () => {
  const storage = createMindReaderStorage(new IDBFactory());
  let failed = true;
  const { service, prompts, respond } = fixture(undefined, undefined, {
    load: storage.load,
    async save(key, value) {
      if (failed) {
        throw new Error("空间不足");
      }
      return storage.save(key, value);
    },
  });
  respond(tools(["thought", "这……是我吧……"]), textReply());
  await idle(service);
  service.start(setup);
  await idle(service);
  assert.match(service.getSnapshot().storageError!, /空间不足/);
  assert.equal(service.getSnapshot().phase, "idle");
  failed = false;
  await service.save();
  assert.equal(service.getSnapshot().storageError, undefined);
  service.quit();
  service.open();
  await idle(service);
  assert.equal(prompts.length, 2);
  assert.deepEqual(service.getSnapshot().game?.events, [{ type: "thought", text: "这……是我吧……" }]);
});

test("延迟返回的旧聊天存档不能覆盖当前聊天的新游戏", async () => {
  const storage = createMindReaderStorage(new IDBFactory());
  const first = fixture(undefined, undefined, storage);
  await idle(first.service);
  first.service.start(setup);
  await idle(first.service);
  first.service.quit();
  const loaded = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const second = fixture(undefined, undefined, {
    save: storage.save,
    async load(key) {
      const saved = await storage.load(key);
      if (saved) {
        loaded.resolve();
        await release.promise;
      }
      return saved;
    },
  });
  await loaded.promise;
  second.changeChat("B");
  await idle(second.service);
  second.service.start({ ...setup, secret: "新聊天" });
  await idle(second.service);
  release.resolve();
  await setImmediate();
  assert.equal(second.service.getSnapshot().game?.secret, "新聊天");
  assert.equal(second.prompts.length, 1);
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
  f.onRequest(async () => new Response("busy", { status: 503 }));
  f.service.start(setup);
  f.service.activity.getSnapshot()!.subscribe((event) => {
    if (event.type === "agent_end") {
      failure.resolve();
    }
  });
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
  assert.equal(f.service.getSnapshot().phase, "paused");
});

test("修改地址中止旧请求，继续时只传公开局面，关闭查询后新 Agent 没有剧情工具", async () => {
  const f = fixture();
  const { service, prompts } = f;
  await idle(service);
  const late = Promise.withResolvers<Response>();
  const waiting = Promise.withResolvers<void>();
  f.onRequest(async () => {
    if (prompts.length === 1) {
      return tools(["thought", "有点眉目了"], ["get_participants"], ["question", "喜欢阳光吗？"]);
    }
    if (prompts.length === 2) {
      waiting.resolve();
      return late.promise;
    }
    return textReply("明白了");
  });
  service.start(setup);
  await waiting.promise;
  f.updateConnection({ baseUrl: "https://new.example.com/v1" });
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
    ["expression", "guess", "question", "requestHint", "resign", "say", "thought"],
  );
  assert.deepEqual(
    JSON.parse(request.messages.at(-1).content).events.map((e: { text: string }) => e.text),
    ["有点眉目了", "喜欢阳光吗？", "是"],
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
  const original = service.activity.getSnapshot();
  f.refreshPeople("刷新后的资料");
  await setImmediate();
  service.send({ type: "answer", text: "是" });
  await idle(service);
  assert.match(prompts[3]!, /刷新后的资料/);
  assert.match(prompts[3]!, /查询才能拿到的资料/);
  assert.equal(service.activity.getSnapshot(), original);
});

test("切换聊天后只恢复本局，退出时暂停，迟到回复不能进入新局", async () => {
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
    return prompts.length === 2 ? tools(["say", "新局"]) : textReply();
  });
  service.start(setup);
  await waiting.promise;
  service.launch();
  service.open();
  assert.equal(prompts.length, 1);
  assert.equal(service.getSnapshot().phase, "thinking");
  f.changeChat("B");
  await idle(service);
  assert.equal(service.getSnapshot().game, undefined);
  assert.equal(service.activity.getSnapshot(), undefined);
  f.changeChat("A");
  await idle(service);
  assert.equal(service.getSnapshot().phase, "paused");
  assert.equal(service.getSnapshot().game?.secret, setup.secret);
  assert.equal(prompts.length, 1);
  service.clearGame();
  service.start(setup);
  late.resolve(tools(["guess", "旧猜测"]));
  await idle(service);
  assert.deepEqual(
    service.getSnapshot().game?.events.map((e) => e.text),
    ["新局"],
  );
  service.quit();
  assert.equal(service.activity.getSnapshot(), undefined);
  service.open();
  await idle(service);
  assert.equal(service.getSnapshot().game?.events[0]?.text, "新局");
  assert.equal(service.activity.getSnapshot()?.state.messages.at(-1)?.role, "assistant");
  assert.equal(prompts.length, 3);
});

test("角色认输后仍可发言，玩家认输也能收到角色回应", async () => {
  const { service, respond } = fixture();
  await idle(service);
  respond(
    tools(["resign"], ["say", "我认输了"], ["thought", "完全没头绪。"], ["say", "答案是什么？"]),
    textReply(),
    textReply("开始吧"),
    tools(["say", "下次加油"]),
    textReply(),
  );
  service.start(setup);
  await idle(service);
  assert.equal(service.getSnapshot().game?.result, "partnerResigned");
  assert.deepEqual(service.getSnapshot().game?.events, [
    { type: "resign" },
    { type: "say", text: "我认输了" },
    { type: "thought", text: "完全没头绪。" },
    { type: "say", text: "答案是什么？" },
  ]);
  service.start(setup);
  await idle(service);
  service.send({ type: "playerResign" });
  await idle(service);
  assert.equal(service.getSnapshot().game?.result, "resigned");
  assert.equal(service.getSnapshot().game?.events.at(-1)?.text, "下次加油");
});

test("前次请求失败后玩家认输，停止再继续也会把新胜负交给模型", async () => {
  const { service, respond, prompts } = fixture();
  await idle(service);
  service.preferences.setAgentOptions({ retries: 0 });
  respond(new Response("busy", { status: 503 }), tools(["say", "下次再来吧"]), textReply());
  service.start(setup);
  await idle(service);
  service.send({ type: "playerResign" });
  service.stop();
  service.retry();
  await idle(service);
  const last = JSON.parse(JSON.parse(prompts[1]!).messages.at(-1).content);
  assert.equal(service.getSnapshot().game?.result, "resigned");
  assert.deepEqual(last, { type: "playerResign" });
  assert.equal(service.getSnapshot().game?.events.at(-1)?.text, "下次再来吧");
});

test("ST 重新打开同名聊天时从 IndexedDB 还原消息，不发送请求", async () => {
  const { service, changeChat, prompts } = fixture();
  await idle(service);
  service.start(setup);
  await idle(service);
  const original = service.activity.getSnapshot()!;
  const game = service.getSnapshot().game;
  changeChat("A");
  await idle(service);
  const restored = service.activity.getSnapshot()!;
  assert.notEqual(restored, original);
  assert.deepEqual(service.getSnapshot().game, game);
  assert.deepEqual(restored.state.messages, structuredClone(original.state.messages));
  assert.equal(prompts.length, 1);
});

for (const mode of ["steer", "interrupt"] as const) {
  test(`生成时连续聊天（${mode}），同一 Agent 按顺序收到每条新输入`, async () => {
    const { service, prompts, onRequest } = fixture();
    await idle(service);
    const started = Promise.withResolvers<void>();
    const first = Promise.withResolvers<Response>();
    onRequest(async () => {
      if (prompts.length === 1) {
        started.resolve();
        return first.promise;
      }
      return prompts.length === 2 ? tools(["say", "收到线索"]) : textReply();
    });
    service.start(setup);
    await started.promise;
    const agent = service.activity.getSnapshot()!;
    service.preferences.setMindReaderChatMode(mode);
    service.send({ type: "chat", text: "线索一" });
    service.send({ type: "chat", text: "线索二" });
    first.resolve(tools(["say", "开场白"]));
    await idle(service);
    assert.equal(prompts.length, 3);
    assert.equal(service.activity.getSnapshot(), agent);
    assert.deepEqual(
      service.getSnapshot().game!.events.map((e) => e.text),
      mode === "steer"
        ? ["线索一", "线索二", "开场白", "收到线索"]
        : ["线索一", "线索二", "收到线索"],
    );
    const messages = JSON.parse(prompts[1]!).messages;
    assert.deepEqual(
      messages.slice(-2).map((m: { content: string }) => JSON.parse(m.content)),
      [
        { type: "chat", text: "线索一" },
        { type: "chat", text: "线索二" },
      ],
    );
    assert.equal(messages.at(-3).role, mode === "steer" ? "tool" : "user");
    assert.equal(agent.hasQueuedMessages(), false);
  });
}

test("Steer 模式下正式回答立即取消同批剩余动作，猜测不消耗次数", async () => {
  const { service, prompts, respond } = fixture();
  await idle(service);
  service.preferences.setMindReaderChatMode("steer");
  respond(tools(["question", "是动物吗？"], ["guess", "猫"]), textReply("让我想想"));
  const unsubscribe = service.subscribe(() => {
    if (service.getSnapshot().game?.events.at(-1)?.type === "question") {
      unsubscribe();
      service.send({ type: "answer", text: "是" });
    }
  });
  service.start(setup);
  await idle(service);
  assert.equal(inspectGame(service.getSnapshot().game!).guesses, 0);
  const messages = JSON.parse(prompts[1]!).messages;
  assert.match(messages.at(-2).content, /aborted/i);
  assert.deepEqual(JSON.parse(messages.at(-1).content), { type: "answer", text: "是" });
});

test("临时错误只在会话内重试，成功的工具不重复执行，下一次错误重新计数", async () => {
  const { service, prompts, respond } = fixture();
  await idle(service);
  service.preferences.setAgentOptions({ retries: 1 });
  respond(
    new Response("busy", { status: 503 }),
    tools(["say", "稍等"]),
    new Response("busy", { status: 503 }),
    tools(["say", "想好了"]),
    textReply(),
  );
  service.start(setup);
  await idle(service);
  assert.equal(prompts.length, 5);
  assert.equal(prompts[0], prompts[1]);
  assert.equal(prompts[2], prompts[3]);
  assert.deepEqual(
    service.getSnapshot().game!.events.map((e) => e.text),
    ["稍等", "想好了"],
  );
});

test("重试等待接受 Steer，立即打断可取消等待并带上所有输入", async (t) => {
  const { service, prompts, respond } = fixture();
  await idle(service);
  service.preferences.setAgentOptions({ retries: 1, retrySeconds: 2 });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  respond(new Response("busy", { status: 503 }), textReply("一起考虑"));
  service.start(setup);
  await setImmediate();
  service.preferences.setMindReaderChatMode("steer");
  service.send({ type: "chat", text: "第一条" });
  t.mock.timers.tick(1999);
  await setImmediate();
  assert.equal(prompts.length, 1);
  service.preferences.setMindReaderChatMode("interrupt");
  service.send({ type: "chat", text: "第二条" });
  await idle(service);
  t.mock.timers.tick(2000);
  await setImmediate();
  assert.equal(prompts.length, 2);
  assert.deepEqual(
    JSON.parse(prompts[1]!)
      .messages.slice(-2)
      .map((m: { content: string }) => JSON.parse(m.content).text),
    ["第一条", "第二条"],
  );
});

test("达到输出上限时不自动重试，手动继续只移除截断内容", async () => {
  const { service, prompts, respond } = fixture();
  await idle(service);
  respond(
    tools(["say", "已生效"]),
    textReply("半截", "length"),
    tools(["say", "完整回复"]),
    textReply(),
  );
  service.start(setup);
  await idle(service);
  assert.equal(service.getSnapshot().phase, "failed");
  assert.equal(prompts.length, 2);
  assert.equal(service.activity.getSnapshot()!.state.messages.at(-1)!.role, "toolResult");
  service.retry();
  await idle(service);
  assert.equal(prompts[1], prompts[2]);
  assert.deepEqual(
    service.getSnapshot().game!.events.map((e) => e.text),
    ["已生效", "完整回复"],
  );
});

test("同次工具循环使用更新的凭据、请求头和输出设置，保留 Pi 的失败原文", async () => {
  const f = fixture();
  const { service, prompts } = f;
  await idle(service);
  f.onRequest(async () => {
    if (prompts.length === 1) {
      f.updateConnection({ apiKey: "new-key", customHeaders: { "X-Test": "new-header" } });
      service.preferences.setAgentOptions({ maxTokens: 512 });
      return tools(["say", "已更新"]);
    }
    f.updateConnection({ apiKey: "another-key" });
    return new Response("拒绝访问 new-key new-header", { status: 401 });
  });
  service.start(setup);
  const agent = service.activity.getSnapshot()!;
  await idle(service);
  assert.equal(service.activity.getSnapshot(), agent);
  assert.equal(prompts.length, 2);
  const second = JSON.parse(prompts[1]!);
  assert.equal(second.max_tokens, 512);
  assert.deepEqual(JSON.parse(second.custom_include_headers), {
    Authorization: "Bearer new-key",
    "X-Test": "new-header",
  });
  assert.match(service.getSnapshot().error!, /拒绝访问 new-key new-header/);
  assert.equal(agent.state.errorMessage, service.getSnapshot().error);
});

test("部分输出后断流，即使上游报告可重试的错误也等玩家手动继续", async () => {
  const { service, prompts, respond } = fixture();
  await idle(service);
  const partial = 'data: {"choices":[{"delta":{"content":"半句话"},"finish_reason":null}]}\n\n';
  const error = 'data: {"error":{"message":"Server error 503"}}\n\n';
  respond(new Response(partial + error), tools(["say", "完整回复"]), textReply());
  service.start(setup);
  await idle(service);
  assert.equal(prompts.length, 1);
  assert.match(service.getSnapshot().error!, /503/);
  assert.deepEqual(service.getSnapshot().game!.events, []);
  service.retry();
  await idle(service);
  assert.equal(prompts[0], prompts[1]);
  assert.deepEqual(service.getSnapshot().game!.events, [{ type: "say", text: "完整回复" }]);
});

test("Steer 插话保留重试等待和已用次数，恢复时包含新线索", async (t) => {
  const { service, prompts, respond } = fixture();
  await idle(service);
  service.preferences.setAgentOptions({ retries: 1, retrySeconds: 2 });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  respond(new Response("busy", { status: 503 }), new Response("busy", { status: 503 }));
  service.preferences.setMindReaderChatMode("steer");
  service.start(setup);
  await setImmediate();
  t.mock.timers.tick(1000);
  service.send({ type: "chat", text: "线索" });
  await setImmediate();
  assert.equal(prompts.length, 1);
  t.mock.timers.tick(1000);
  await setImmediate();
  assert.equal(prompts.length, 2);
  const last = JSON.parse(prompts[1]!).messages.at(-1);
  assert.deepEqual(JSON.parse(last.content), { type: "chat", text: "线索" });
  assert.equal(service.getSnapshot().phase, "failed");
});

test("Pi 为截断的工具补齐未执行结果，继续时连同半截调用一起移除", async () => {
  const { service, prompts } = fixture();
  await idle(service);
  service.start(setup);
  await idle(service);
  const agent = service.activity.getSnapshot()!;
  const previous = agent.state.messages.at(-1)!;
  assert.equal(previous.role, "assistant");
  // ST 会在传输层拒绝截断的工具。这里直接模拟 Pi 能收到的原生 length 消息。
  const send = agent.streamFunction;
  agent.streamFunction = () => {
    const stream = createAssistantMessageEventStream();
    stream.end({
      ...previous,
      stopReason: "length",
      content: [
        { type: "toolCall", name: "guess", id: "unfinished-guess", arguments: { text: "猫" } },
        { type: "toolCall", name: "say", id: "unfinished-say", arguments: { text: "半句话" } },
      ],
    });
    return stream;
  };
  service.send({ type: "chat", text: "有四条腿" });
  await idle(service);
  assert.equal(service.getSnapshot().phase, "failed");
  assert.deepEqual(
    agent.state.messages.map((m) => m.role),
    ["system", "user", "assistant", "user"],
  );
  agent.streamFunction = send;
  service.retry();
  await idle(service);
  assert.equal(prompts.length, 2);
  assert.doesNotMatch(prompts[1]!, /unfinished-|半句话/);
  assert.deepEqual(
    service.getSnapshot().game!.events.map((e) => e.text),
    ["有四条腿"],
  );
});

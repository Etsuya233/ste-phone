import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { appData } from "../../../tests/fixtures/app-data.ts";
import { createStAiTransport } from "../../infrastructure/host/ai-transport.ts";
import { MindReaderEntry } from "./entry.ts";
import { MindReaderService } from "./game-service.ts";
import { readGameData, type GameData } from "./game-records.ts";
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
function reply(wakeAfter?: number) {
  const content = JSON.stringify({
    wakeAfter,
    actions: [{ type: "question", text: "是动物吗？" }],
  });
  return new Response(
    "data: " +
      JSON.stringify({ choices: [{ delta: { content }, finish_reason: "stop" }] }) +
      "\n\ndata: [DONE]\n\n",
  );
}

function fixture(preference: string | null = model.id) {
  const other = { ...model, id: "default", name: "按次计费", model: "other-model" };
  let connections = [other, model];
  let connectionsChanged = () => {};
  let preferenceChanged = () => {};
  let requestLimit: number | null = 6;
  const saved = new Map<string, GameData>();
  const prompts: string[] = [];
  let current = "A";
  let changed = () => {};
  let modelReply = async () => reply();
  let save = async () => {};
  let override: string | null = null;
  let storyTools = true;
  const service = new MindReaderService({
    appId: "mind-reader",
    chat: {
      getSnapshot: () => ({ id: current, name: current }),
      subscribe: (fn) => {
        changed = fn;
        return () => {};
      },
    },
    storage: {
      read: (chatId) => saved.get(chatId) ?? null,
      async write(chatId, space, data) {
        await save();
        saved.set(chatId, readGameData(data));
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
      storyToolsEnabled: () => storyTools,
      setStoryTools(enabled) {
        storyTools = enabled;
        preferenceChanged();
      },
      getRequestLimit: () => requestLimit,
      setRequestLimit(limit) {
        requestLimit = limit;
        preferenceChanged();
      },
      subscribe: (fn) => {
        preferenceChanged = fn;
        return () => {};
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
      identity: async () => ({
        sourceId: "memory",
        scopeId: "instance",
        stableScopeId: "stable",
        name: "剧情",
        schemaVersion: 1,
        schemaKey: "s",
        databaseKey: "db",
      }),
      readCharacters: async () => [
        { name: "甲", id: "p", profileText: "玩家" },
        { name: "乙", id: "a", profileText: "查询才能拿到的资料" },
      ],
      readRelationships: async () => [],
    }),
  });
  service.open();
  return {
    service,
    prompts,
    saved,
    storyTools(enabled: boolean) {
      storyTools = enabled;
      preferenceChanged();
    },
    removeGameModel() {
      connections = [other];
      connectionsChanged();
    },
    changeChat(chat: string) {
      current = chat;
      changed();
    },
    onSave(fn: typeof save) {
      save = fn;
    },
    onRequest(fn: typeof modelReply) {
      modelReply = fn;
    },
  };
}

async function idle(service: MindReaderService) {
  if (service.getSnapshot().phase === "idle") {
    return;
  }
  await new Promise<void>((resolve) => {
    const unsubscribe = service.subscribe(() => {
      if (service.getSnapshot().phase === "idle") {
        unsubscribe();
        resolve();
      }
    });
  });
}

test("开局和角色动作保存失败分别重试，不重复调用模型或生成另一局", async () => {
  const f = fixture();
  await idle(f.service);
  let failures = 2;
  f.onSave(async () => {
    if (failures-- > 0) {
      throw Error("存档失败");
    }
  });
  const id = f.service.start(setup);
  await idle(f.service);
  assert.equal(f.prompts.length, 0);
  assert.equal(f.service.getSnapshot().canRetry, true);
  let writes = 0;
  f.onSave(async () => {
    if (++writes === 2) {
      throw Error("动作存档失败");
    }
  });
  f.service.retry();
  await idle(f.service);
  assert.equal(f.service.getSnapshot().error, "动作存档失败");
  assert.equal(f.saved.get("A")!.games[0]!.events.length, 0);
  f.service.retry();
  await idle(f.service);
  assert.equal(f.service.getSnapshot().error, null);
  assert.equal(f.prompts.length, 1);
  assert.doesNotMatch(f.prompts[0]!, /保密内容/);
  assert.equal(f.saved.get("A")!.games[0]!.id, id);
  assert.equal(f.saved.get("A")!.games.length, 1);
  assert.equal(f.saved.get("A")!.games[0]!.events.length, 1);
  f.service.quit();
  f.service.open();
  await idle(f.service);
  f.service.resume();
  assert.equal(f.prompts.length, 1);
  assert.equal(inspectGame(f.service.getSnapshot().games[0]!).pending?.text, "是动物吗？");
  f.service.resign();
  await idle(f.service);
  assert.equal(f.saved.get("A")!.games[0]!.result, "resigned");
});

test("切换聊天取消决策，切回时仅续未完成的回合", async () => {
  const f = fixture();
  await idle(f.service);
  const gate = Promise.withResolvers<Response>();
  const started = Promise.withResolvers<void>();
  f.onRequest(() => {
    started.resolve();
    return gate.promise;
  });
  const id = f.service.start(setup);
  await started.promise;
  f.changeChat("B");
  await idle(f.service);
  gate.resolve(reply());
  await setImmediate();
  assert.equal(f.service.getSnapshot().games.length, 0);
  assert.equal(f.saved.has("B"), false);
  assert.equal(f.saved.get("A")!.games[0]!.events.length, 0);
  f.changeChat("A");
  await idle(f.service);
  assert.equal(f.service.getSnapshot().games[0]!.id, id);
  f.onRequest(async () => reply());
  f.service.resume();
  await idle(f.service);
  assert.equal(f.prompts.length, 2);
  assert.equal(f.saved.get("A")!.games[0]!.events.length, 1);
});

test("保存期间切换聊天，写入仍归原聊天，禁止触发下一次决策", async () => {
  const f = fixture();
  await idle(f.service);
  const gate = Promise.withResolvers<void>();
  f.onSave(() => gate.promise);
  f.service.start(setup);
  assert.equal(f.service.canQuit(), false);
  f.changeChat("B");
  gate.resolve();
  await idle(f.service);
  assert.equal(f.prompts.length, 0);
  assert.equal(f.service.getSnapshot().games.length, 0);
  assert.equal(f.saved.get("A")!.games.length, 1);
  assert.equal(f.service.canQuit(), true);
});

function modelOutput(actions: unknown[]) {
  const delta = { content: JSON.stringify({ actions }) };
  return new Response(
    "data: " +
      JSON.stringify({ choices: [{ delta, finish_reason: "stop" }] }) +
      "\n\ndata: [DONE]\n\n",
  );
}

function toolOutput(id: string, name = "get_participants") {
  const delta = {
    role: "assistant",
    tool_calls: [{ index: 0, id, type: "function", function: { name, arguments: "{}" } }],
  };
  return new Response(
    "data: " +
      JSON.stringify({ choices: [{ delta, finish_reason: "tool_calls" }] }) +
      "\n\ndata: [DONE]\n\n",
  );
}

test("Pi 原生查询按轮复用，输入只追加新事件，活动与存档分离", async () => {
  const f = fixture();
  await idle(f.service);
  f.onRequest(async () => (f.prompts.length === 1 ? toolOutput("get-1") : reply()));
  f.service.start(setup);
  await idle(f.service);
  assert.equal(f.service.getSnapshot().error, null);
  assert.equal(f.prompts.length, 2);
  const first = JSON.parse(f.prompts[0]!);
  assert.deepEqual(first.tools.map((t: { function: { name: string } }) => t.function.name).sort(), [
    "browse_records",
    "get_participants",
    "get_records",
    "get_related_background",
    "get_story_context",
    "list_tables",
  ]);
  assert.doesNotMatch(f.prompts[0]!, /查询才能拿到的资料|保密内容/);
  const next = JSON.parse(f.prompts[1]!);
  assert.equal(next.messages.at(-1).role, "tool");
  assert.equal(next.messages.at(-1).tool_call_id, "get-1");
  assert.match(next.messages.at(-1).content, /查询才能拿到的资料/);
  const activity = f.service.getSnapshot().activity[0]!;
  assert.deepEqual(
    activity.steps.map((s) => s.kind),
    ["request", "tool", "request", "action"],
  );
  assert.equal(activity.steps[1]?.status, "completed");
  f.onRequest(async () => modelOutput([{ type: "guess", text: "猫" }]));
  f.service.send({ type: "answer", text: "是" });
  await idle(f.service);
  const later = JSON.parse(f.prompts[2]!);
  assert.deepEqual(later.messages.slice(0, next.messages.length), next.messages);
  assert.deepEqual(JSON.parse(later.messages.at(-1).content).events, [
    { type: "answer", text: "是" },
  ]);
  assert.doesNotMatch(JSON.stringify(f.saved.get("A")), /查询才能拿到的资料|tool_call/);
  assert.doesNotMatch(JSON.stringify(f.service.getSnapshot().activity), /保密内容/);
  f.service.send({ type: "verdict", text: "猜对了" });
  await idle(f.service);
  f.onRequest(async () => reply());
  f.service.start(setup);
  await idle(f.service);
  assert.doesNotMatch(f.prompts.at(-1)!, /查询才能拿到的资料|猫/);
  assert.equal(f.service.getSnapshot().activity.length, 1);
});

test("插话只继承已完成的工具查询和动作，不会暴露尚未播放的猜测", async () => {
  const f = fixture();
  await idle(f.service);
  const waiting = Promise.withResolvers<void>();
  const unsubscribe = f.service.subscribe(() => {
    if (f.service.getSnapshot().phase === "playing") {
      waiting.resolve();
    }
  });
  f.onRequest(async () =>
    f.prompts.length === 1
      ? toolOutput("remember")
      : modelOutput([
          { type: "say", text: "我知道了" },
          { type: "wait", seconds: 3 },
          { type: "guess", text: "未公布的答案" },
        ]),
  );
  f.service.start(setup);
  await waiting.promise;
  unsubscribe();
  f.onRequest(async () => reply());
  f.service.send({ type: "chat", text: "等一下" });
  await idle(f.service);
  const activity = f.service.getSnapshot().activity;
  assert.equal(activity[0]?.status, "cancelled");
  assert.equal(activity[1]?.status, "completed");
  assert.match(f.prompts.at(-1)!, /查询才能拿到的资料/);
  assert.match(f.prompts.at(-1)!, /我知道了/);
  assert.doesNotMatch(f.prompts.at(-1)! + JSON.stringify(activity), /未公布的答案/);
});

test("连续工具循环有整轮上限，失败不写入游戏动作，可手动重试", async () => {
  const f = fixture();
  await idle(f.service);
  f.onRequest(async () => toolOutput("loop-" + f.prompts.length));
  f.service.start(setup);
  await idle(f.service);
  assert.equal(f.prompts.length, 6);
  assert.match(f.service.getSnapshot().error!, /上限/);
  assert.equal(f.service.getSnapshot().games[0]?.events.length, 0);
  assert.equal(f.service.getSnapshot().activity[0]?.status, "failed");
  f.onRequest(async () => reply());
  f.service.retry();
  await idle(f.service);
  assert.equal(f.service.getSnapshot().error, null);
  assert.equal(f.service.getSnapshot().games[0]?.events.length, 1);
});

test("读心术必须显式选择 API，删除连接会取消提醒且不调用默认连接", async () => {
  const f = fixture(null);
  await idle(f.service);
  assert.throws(() => f.service.start(setup), /选择 API/);
  f.service.selectModel(model.id);
  assert.equal(f.prompts.length, 0);
  f.onRequest(async () => reply(25));
  f.service.start(setup);
  await idle(f.service);
  assert.equal(JSON.parse(f.prompts[0]!).model, model.model);
  assert.equal(f.service.getSnapshot().wakeScheduled, true);
  f.removeGameModel();
  assert.equal(f.service.getSnapshot().models.missing, true);
  assert.equal(f.service.getSnapshot().wakeScheduled, false);
  f.service.send({ type: "answer", text: "是" });
  await idle(f.service);
  assert.equal(f.prompts.length, 1);
  assert.equal(f.service.getSnapshot().games[0]!.events.length, 1);
});

test("切换连接中断当前查询，手动继续后不转发原连接的工具结果", async () => {
  const f = fixture();
  await idle(f.service);
  const gate = Promise.withResolvers<Response>();
  const started = Promise.withResolvers<void>();
  f.onRequest(async () => {
    if (f.prompts.length === 1) {
      return toolOutput("first");
    }
    started.resolve();
    return gate.promise;
  });
  f.service.start(setup);
  await started.promise;
  f.service.selectModel("default");
  gate.resolve(reply());
  await setImmediate();
  assert.equal(f.service.getSnapshot().activity[0]?.status, "cancelled");
  assert.equal(f.prompts.length, 2);
  assert.match(f.prompts[1]!, /查询才能拿到的资料/);
  f.onRequest(async () => reply());
  f.service.retry();
  await idle(f.service);
  assert.equal(JSON.parse(f.prompts[2]!).model, "other-model");
  assert.doesNotMatch(f.prompts[2]!, /查询才能拿到的资料/);
  const requests = f.service
    .getSnapshot()
    .activity.flatMap((run) => run.steps)
    .filter((step) => step.kind === "request");
  assert.deepEqual(
    requests.map((step) => step.connectionName),
    ["游戏", "游戏", "按次计费"],
  );
});

test("请求上限可调，选择不限后允许连续查询超过原有次数", async () => {
  const f = fixture();
  await idle(f.service);
  f.service.setRequestLimit(2);
  f.onRequest(async () =>
    f.prompts.length <= 16 ? toolOutput("query-" + f.prompts.length) : reply(),
  );
  f.service.start(setup);
  await idle(f.service);
  assert.equal(f.prompts.length, 2);
  assert.match(f.service.getSnapshot().error!, /上限/);
  f.service.setRequestLimit(null);
  assert.equal(f.service.getSnapshot().models.requestLimit, null);
  f.service.retry();
  await idle(f.service);
  assert.equal(f.service.getSnapshot().error, null);
  assert.equal(f.prompts.length, 17);
  assert.equal(f.service.getSnapshot().games[0]?.events.length, 1);
});

test("游戏中心只读旧版对局，能续局和回顾，切换聊天时同步清空", async () => {
  const f = fixture();
  await idle(f.service);
  const entry = new MindReaderEntry(f.service);
  const id = f.service.start(setup);
  await idle(f.service);
  const ongoing = entry.getSnapshot();
  assert.equal(entry.getSnapshot(), ongoing);
  assert.equal(ongoing.matches[0]?.result, undefined);
  assert.doesNotMatch(JSON.stringify(ongoing.matches), /保密内容|是动物吗/);
  entry.launch(id);
  assert.deepEqual(entry.target, { page: "play", id });
  assert.equal(f.prompts.length, 1);
  f.service.resign();
  await idle(f.service);
  assert.equal(entry.getSnapshot().matches[0]?.result, "loss");
  assert.ok(entry.getSnapshot().matches[0]?.finishedAt);
  entry.quit();
  delete f.saved.get("A")!.games[0]!.finishedAt;
  entry.open();
  await idle(f.service);
  assert.equal(entry.getSnapshot().matches[0]?.finishedAt, undefined);
  entry.launch(id);
  assert.deepEqual(entry.target, { page: "review", id });
  assert.equal(f.prompts.length, 1);
  f.changeChat("B");
  assert.equal(entry.getSnapshot().matches.length, 0);
  await idle(f.service);
  assert.equal(entry.getSnapshot().matches.length, 0);
});

test("独立 API 找不到时阻止开局，只有明确恢复跟随才使用中心连接", async () => {
  const f = fixture("default");
  await idle(f.service);
  f.service.selectModel("test");
  assert.equal(f.service.getSnapshot().models.selected?.id, "test");
  f.removeGameModel();
  assert.equal(f.service.getSnapshot().models.selected, undefined);
  assert.throws(() => f.service.start(setup), /选择 API/);
  f.service.selectModel(null);
  assert.equal(f.prompts.length, 0);
  f.service.start(setup);
  await idle(f.service);
  assert.equal(JSON.parse(f.prompts[0]!).model, "other-model");
});

test("关闭剧情查询后不注册工具且不携带此前的工具结果", async () => {
  const f = fixture();
  await idle(f.service);
  f.onRequest(async () => (f.prompts.length === 1 ? toolOutput("read") : reply(30)));
  f.service.start(setup);
  await idle(f.service);
  assert.match(f.prompts[1]!, /查询才能拿到的资料/);
  f.storyTools(false);
  assert.equal(f.service.getSnapshot().wakeScheduled, false);
  f.onRequest(async () => reply());
  f.service.send({ type: "answer", text: "是" });
  await idle(f.service);
  const last = f.prompts.at(-1)!;
  assert.equal(JSON.parse(last).tools?.length ?? 0, 0);
  assert.doesNotMatch(last, /查询才能拿到的资料|tool_call_id/);
  assert.match(last, /是动物吗/);
});

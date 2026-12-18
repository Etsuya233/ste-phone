import type { GameAgentOptions } from "../settings/public.ts";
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
  return modelOutput([{ type: "question", text: "是动物吗？" }], wakeAfter);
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
  const saved = new Map<string, GameData>();
  const prompts: string[] = [];
  let current = "A";
  let changed = () => {};
  let modelReply = async () => reply();
  let save = async () => {};
  let override: string | null = null;
  let storyTools = true;
  let revision = 0;
  let refresh = () => {};
  const source = appData({});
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
        { name: "乙", id: "a", profileText },
      ],
      readRelationships: async () => [],
    }),
  });
  service.open();
  return {
    service,
    prompts,
    saved,
    refreshPeople() {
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
  if (service.getSnapshot().phase === "idle" && !service.getSnapshot().saving) {
    return;
  }
  await new Promise<void>((resolve) => {
    const unsubscribe = service.subscribe(() => {
      if (service.getSnapshot().phase === "idle" && !service.getSnapshot().saving) {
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
  assert.equal(f.service.getSnapshot().retry?.kind, "save");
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

function modelOutput(actions: unknown[], wakeAfter?: number) {
  return toolOutput("submit", "submit_actions", JSON.stringify({ actions, wakeAfter }));
}

function toolOutput(id: string, name = "get_participants", args = "{}") {
  return toolBatch([{ id, name, args }]);
}

function toolBatch(calls: { id: string; name: string; args: string }[]) {
  const delta = {
    role: "assistant",
    tool_calls: calls.map(({ id, name, args }, index) => ({
      index,
      id,
      type: "function",
      function: { name, arguments: args },
    })),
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
  assert.equal(first.tool_choice, "required");
  assert.deepEqual(first.tools.map((t: { function: { name: string } }) => t.function.name).sort(), [
    "browse_records",
    "get_participants",
    "get_records",
    "get_related_background",
    "get_story_context",
    "list_tables",
    "submit_actions",
  ]);
  assert.doesNotMatch(f.prompts[0]!, /查询才能拿到的资料|保密内容/);
  const next = JSON.parse(f.prompts[1]!);
  assert.equal(next.messages.at(-1).role, "tool");
  assert.equal(next.messages.at(-1).tool_call_id, "get-1");
  assert.match(next.messages.at(-1).content, /查询才能拿到的资料/);
  const activity = f.service.activity.getSnapshot()[0]!;
  assert.deepEqual(
    activity.steps.map((s) => s.kind),
    ["request", "tool", "request", "tool", "event"],
  );
  const request = activity.steps[0]!;
  assert.equal(request.kind, "request");
  const input = request.input as {
    systemPrompt: string;
    tools: { name: string }[];
    messages: { role: string }[];
  };
  assert.equal(input.systemPrompt, first.messages[0].content);
  assert.deepEqual(
    input.tools.map((tool) => tool.name),
    first.tools.map((tool: { function: { name: string } }) => tool.function.name),
  );
  assert.deepEqual(
    input.messages.map((m) => m.role),
    ["user"],
  );
  assert.equal(activity.steps[1]?.status, "completed");
  f.onRequest(async () => modelOutput([{ type: "guess", text: "猫" }]));
  f.service.send({ type: "answer", text: "是" });
  await idle(f.service);
  const later = JSON.parse(f.prompts[2]!);
  assert.deepEqual(later.messages.slice(0, next.messages.length), next.messages);
  assert.deepEqual(JSON.parse(later.messages.at(-1).content).events, [
    { type: "question", text: "是动物吗？" },
    { type: "answer", text: "是" },
  ]);
  assert.doesNotMatch(JSON.stringify(f.saved.get("A")), /查询才能拿到的资料|tool_call/);
  assert.doesNotMatch(JSON.stringify(f.service.activity.getSnapshot()), /保密内容/);
  f.service.send({ type: "verdict", text: "猜对了" });
  await idle(f.service);
  f.onRequest(async () => reply());
  f.service.start(setup);
  await idle(f.service);
  assert.doesNotMatch(f.prompts.at(-1)!, /查询才能拿到的资料|猫/);
  assert.equal(f.service.activity.getSnapshot().length, 1);
});

test("插话只继承已完成的查询和动作，未播放的猜测仅在调试记录中可见", async () => {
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
  const activity = f.service.activity.getSnapshot();
  assert.equal(activity[0]?.status, "cancelled");
  assert.equal(activity[1]?.status, "completed");
  assert.match(f.prompts.at(-1)!, /查询才能拿到的资料/);
  assert.match(f.prompts.at(-1)!, /我知道了/);
  assert.doesNotMatch(f.prompts.at(-1)!, /未公布的答案/);
  assert.match(JSON.stringify(activity[0]), /未公布的答案/);
});

test("设置请求上限后中止连续工具循环，失败不写入游戏动作，可手动重试", async () => {
  const f = fixture();
  await idle(f.service);
  f.service.preferences.setAgentOptions({ requestLimit: 6 });
  f.onRequest(async () => toolOutput("loop-" + f.prompts.length));
  f.service.start(setup);
  await idle(f.service);
  assert.equal(f.prompts.length, 6);
  assert.match(f.service.getSnapshot().error!, /上限/);
  assert.equal(f.service.getSnapshot().games[0]?.events.length, 0);
  assert.equal(f.service.activity.getSnapshot()[0]?.status, "failed");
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
  assert.equal(f.service.activity.getSnapshot()[0]?.status, "cancelled");
  assert.equal(f.prompts.length, 2);
  assert.match(f.prompts[1]!, /查询才能拿到的资料/);
  f.onRequest(async () => reply());
  f.service.retry();
  await idle(f.service);
  assert.equal(JSON.parse(f.prompts[2]!).model, "other-model");
  assert.doesNotMatch(f.prompts[2]!, /查询才能拿到的资料/);
  const requests = f.service.activity
    .getSnapshot()
    .flatMap((run) => run.steps)
    .filter((step) => step.kind === "request");
  assert.deepEqual(
    requests.map((step) => step.connectionName),
    ["游戏", "游戏", "按次计费"],
  );
});

test("请求上限可调，选择不限后允许连续查询超过原有次数", async () => {
  const f = fixture();
  await idle(f.service);
  f.service.preferences.setAgentOptions({ requestLimit: 2 });
  f.onRequest(async () =>
    f.prompts.length <= 16 ? toolOutput("query-" + f.prompts.length) : reply(),
  );
  f.service.start(setup);
  await idle(f.service);
  assert.equal(f.prompts.length, 2);
  assert.match(f.service.getSnapshot().error!, /上限/);
  f.service.preferences.setAgentOptions({ requestLimit: null });
  assert.equal(f.service.preferences.getAgentOptions().requestLimit, null);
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

test("关闭剧情查询后只保留动作提交工具，不携带此前查询结果", async () => {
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
  assert.deepEqual(
    JSON.parse(last).tools.map((tool: { function: { name: string } }) => tool.function.name),
    ["submit_actions"],
  );
  assert.doesNotMatch(last, /查询才能拿到的资料|tool_call_id/);
  assert.match(last, /是动物吗/);
});

function truncated() {
  const data = {
    choices: [
      { delta: { reasoning_content: "逐条核对", content: "残缺回复" }, finish_reason: "length" },
    ],
    usage: { prompt_tokens: 28771, completion_tokens: 4096, total_tokens: 32867 },
  };
  return new Response("data: " + JSON.stringify(data) + "\n\ndata: [DONE]\n\n");
}

test("截断、部分断流和 HTTP 错误都重发同一个请求，三次重试不占决策次数", async () => {
  const f = fixture();
  await idle(f.service);
  f.service.preferences.setAgentOptions({ requestLimit: 2, maxTokens: 32768 });
  f.onRequest(async () => {
    switch (f.prompts.length) {
      case 1:
        return toolOutput("once");
      case 2:
        return truncated();
      case 3:
        return new Response('data: {"choices":[{"delta":{"content":"半截"}}]}\n\n');
      case 4:
        return new Response("denied", { status: 401 });
      default:
        return reply();
    }
  });
  f.service.start(setup);
  await idle(f.service);
  const { error, games } = f.service.getSnapshot();
  const activity = f.service.activity.getSnapshot();
  assert.equal(error, null);
  assert.equal(f.prompts.length, 5);
  assert.equal(new Set(f.prompts.slice(1)).size, 1);
  assert.equal(JSON.parse(f.prompts[0]!).max_tokens, 32768);
  assert.equal(games[0]!.events.length, 1);
  const steps = activity[0]!.steps;
  assert.equal(steps.filter((s) => s.kind === "tool").length, 2);
  const requests = steps.filter((s) => s.kind === "request");
  assert.deepEqual(
    requests.map((s) => s.status),
    ["completed", "failed", "failed", "failed", "completed"],
  );
  assert.equal(requests[1]?.stopReason, "length");
  assert.equal(requests[1]?.tokens, 32867);
  assert.equal(requests[1]?.usage?.output, 4096);
  assert.match(JSON.stringify(requests[1]?.content), /逐条核对/);
  assert.doesNotMatch(JSON.stringify(games), /半截|残缺|逐条核对/);
});

test("不指定输出上限，工具和动作错误在同一轮纠正，仅执行最终动作", async () => {
  const f = fixture();
  await idle(f.service);
  f.onRequest(async () => {
    switch (f.prompts.length) {
      case 1:
        return toolOutput("missing", "unknown");
      case 2:
        return toolOutput("invalid", "submit_actions", "{}");
      case 3:
        return modelOutput([{ type: "say", text: "错误草稿" }]);
      default:
        return reply();
    }
  });
  f.service.start(setup);
  await idle(f.service);
  const { error, games } = f.service.getSnapshot();
  const activity = f.service.activity.getSnapshot();
  assert.equal(error, null);
  assert.equal(f.prompts.length, 4);
  const last = JSON.parse(f.prompts.at(-1)!);
  assert.ok(!("max_tokens" in last || "max_completion_tokens" in last));
  assert.match(last.messages.at(-1).content, /没有提问或猜测/);
  assert.match(f.prompts.at(-1)!, /错误草稿/);
  assert.equal(activity.length, 1);
  const tool = activity[0]?.steps.find((s) => s.kind === "tool");
  assert.match(tool?.output ?? "", /Tool unknown not found/);
  assert.equal(last.messages.at(-1).role, "tool");
  assert.equal(
    activity[0]?.steps.filter((s) => s.kind === "tool" && s.status === "failed").length,
    3,
  );
  assert.deepEqual(games[0]?.events, [{ type: "question", text: "是动物吗？" }]);
});

test("重试耗尽保留实际错误，关闭重试立即返回，玩家可再次发起", async () => {
  const f = fixture();
  await idle(f.service);
  f.onRequest(async () => truncated());
  f.service.start(setup);
  await idle(f.service);
  assert.equal(f.prompts.length, 4);
  assert.match(f.service.getSnapshot().error!, /length/);
  assert.equal(f.service.getSnapshot().games[0]?.events.length, 0);
  f.service.preferences.setAgentOptions({ retries: 0 });
  f.service.retry();
  await idle(f.service);
  assert.equal(f.prompts.length, 5);
  f.onRequest(async () => reply());
  f.service.retry();
  await idle(f.service);
  assert.equal(f.service.getSnapshot().error, null);
});

test("重试倒计时可以立即停止，停止后不再发送请求", async (t) => {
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
  f.onRequest(async () => truncated());
  f.service.start(setup);
  await failure.promise;
  await setImmediate();
  t.mock.timers.tick(1999);
  await setImmediate();
  assert.equal(f.prompts.length, 1);
  f.service.stop();
  t.mock.timers.tick(5000);
  await setImmediate();
  assert.equal(f.prompts.length, 1);
  assert.equal(f.service.activity.getSnapshot()[0]?.status, "cancelled");
});

test("超过旧工具预算后仍沿用早期查询，长时间等待不打断当前请求", async (t) => {
  const f = fixture(model.id, "人物资料".repeat(13000));
  await idle(f.service);
  const gate = Promise.withResolvers<Response>();
  const waiting = Promise.withResolvers<void>();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  f.onRequest(async () => {
    if (f.prompts.length === 1) {
      return toolOutput("early", "list_tables");
    }
    if (f.prompts.length === 3) {
      return toolOutput("large");
    }
    if (f.prompts.length === 5) {
      waiting.resolve();
      return gate.promise;
    }
    return reply();
  });
  f.service.start(setup);
  await idle(f.service);
  f.service.send({ type: "answer", text: "是" });
  await idle(f.service);
  f.service.send({ type: "answer", text: "否" });
  await waiting.promise;
  t.mock.timers.tick(120000);
  gate.resolve(reply());
  await idle(f.service);
  assert.equal(f.service.getSnapshot().error, null);
  const messages = JSON.parse(f.prompts[4]!).messages.filter(
    (m: { role: string }) => m.role === "tool",
  );
  assert.equal(messages[0].tool_call_id, "early");
  assert.equal(messages[1].tool_call_id, "large");
  assert.ok(messages[1].content.length > 48000);
});

test("同一连接改地址会取消倒计时，继续时只请求新地址", async (t) => {
  const f = fixture();
  await idle(f.service);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  f.service.preferences.setAgentOptions({ retrySeconds: 2 });
  const failure = Promise.withResolvers<void>();
  f.service.activity.subscribe(() => {
    if (f.service.activity.getSnapshot()[0]?.steps[0]?.status === "failed") {
      failure.resolve();
    }
  });
  f.onRequest(async () => (f.prompts.length === 1 ? truncated() : reply()));
  f.service.start(setup);
  await failure.promise;
  await setImmediate();
  f.changeUrl("https://new.invalid/v1");
  t.mock.timers.tick(3000);
  await setImmediate();
  assert.equal(f.prompts.length, 1);
  assert.equal(f.service.activity.getSnapshot()[0]?.status, "cancelled");
  assert.deepEqual(f.saved.get("A")!.games[0]!.events, []);
  f.service.retry();
  await idle(f.service);
  assert.deepEqual(
    f.prompts.map((p) => JSON.parse(p).custom_url),
    [model.baseUrl, "https://new.invalid/v1"],
  );
});

test("同一连接改地址后忽略旧请求的迟到回复", async () => {
  const f = fixture();
  await idle(f.service);
  const pending = Promise.withResolvers<Response>();
  const sent = Promise.withResolvers<void>();
  f.onRequest(() => {
    sent.resolve();
    return pending.promise;
  });
  f.service.start(setup);
  await sent.promise;
  f.changeUrl("https://new.invalid/v1");
  pending.resolve(reply());
  await setImmediate();
  assert.equal(f.service.activity.getSnapshot()[0]?.status, "cancelled");
  assert.deepEqual(f.saved.get("A")!.games[0]!.events, []);
});

test("错误参数在工具记录中显示模型收到的错误", async () => {
  const f = fixture();
  await idle(f.service);
  f.onRequest(async () =>
    f.prompts.length === 1 ? toolOutput("bad", "get_records", "{}") : reply(),
  );
  f.service.start(setup);
  await idle(f.service);
  const step = f.service.activity.getSnapshot()[0]?.steps.find((s) => s.kind === "tool");
  assert.equal(step?.status, "failed");
  assert.equal(step?.output, JSON.parse(f.prompts[1]!).messages.at(-1).content);
});

test("截断的工具保留分片原文和 length，重试成功前不执行工具", async () => {
  const f = fixture();
  await idle(f.service);
  const parts = ['{"characterIds":["', "未完成"];
  const frames = parts.map((text, index) => {
    const call = {
      index: 0,
      ...(!index ? { id: "lookup", type: "function" } : {}),
      function: { name: index ? undefined : "get_participants", arguments: text },
    };
    const choice = { delta: { tool_calls: [call] }, finish_reason: index ? "length" : null };
    return "data: " + JSON.stringify({ choices: [choice] }) + "\n\n";
  });
  f.onRequest(async () =>
    f.prompts.length === 1 ? new Response(frames.join("") + "data: [DONE]\n\n") : reply(),
  );
  f.service.start(setup);
  await idle(f.service);
  const steps = f.service.activity.getSnapshot()[0]!.steps;
  const first = steps[0]!;
  assert.equal(first.kind, "request");
  assert.equal(first.status, "failed");
  assert.equal(first.stopReason, "length");
  const call = first.content[0]!;
  assert.equal(call.type, "toolCall");
  assert.equal(call.arguments, parts.join(""));
  assert.deepEqual(
    steps.map((s) => s.kind),
    ["request", "request", "tool", "event"],
  );
  assert.equal(f.prompts[0], f.prompts[1]);
});

test("查询和提交同批只请求一次，工具结果可复用，未播放的动作不进入历史", async () => {
  const f = fixture();
  await idle(f.service);
  f.onRequest(async () =>
    toolBatch([
      { id: "mixed", name: "get_participants", args: "{}" },
      {
        id: "plan",
        name: "submit_actions",
        args: JSON.stringify({
          actions: [
            { type: "say", text: "想想看" },
            { type: "wait", seconds: 10 },
            { type: "guess", text: "隐藏猜测" },
          ],
        }),
      },
    ]),
  );
  const waiting = Promise.withResolvers<void>();
  const unsubscribe = f.service.subscribe(() => {
    if (f.service.getSnapshot().phase === "playing") {
      waiting.resolve();
    }
  });
  f.service.start(setup);
  await waiting.promise;
  unsubscribe();
  assert.equal(f.prompts.length, 1);
  f.service.stop();
  f.onRequest(async () => reply());
  f.service.retry();
  await idle(f.service);
  assert.equal(f.prompts.length, 2);
  assert.match(f.prompts[1]!, /查询才能拿到的资料/);
  assert.doesNotMatch(f.prompts[1]!, /隐藏猜测/);
  assert.equal(f.service.getSnapshot().error, null);
});

test("纯文本 JSON 不再作为游戏动作执行", async () => {
  const f = fixture();
  await idle(f.service);
  f.onRequest(async () => {
    const content = JSON.stringify({ actions: [{ type: "resign" }] });
    const data = { choices: [{ delta: { content }, finish_reason: "stop" }] };
    return new Response("data: " + JSON.stringify(data) + "\n\ndata: [DONE]\n\n");
  });
  f.service.start(setup);
  await idle(f.service);
  assert.match(f.service.getSnapshot().error!, /submit_actions/);
  assert.equal(f.prompts.length, 1);
  assert.equal(f.service.getSnapshot().games[0]?.result, undefined);
});

// 开局写入先完成，让测试决定角色首批动作的写入结果。
async function pendingActionSave(
  response = modelOutput(
    [
      { type: "say", text: "开场" },
      { type: "wait", seconds: 0.01 },
      { type: "question", text: "旧问题" },
    ],
    30,
  ),
) {
  const f = fixture();
  await idle(f.service);
  const writing = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let writes = 0;
  f.onSave(async () => {
    if (++writes === 2) {
      writing.resolve();
      await release.promise;
    }
  });
  f.onRequest(async () => response);
  f.service.start(setup);
  await writing.promise;
  return { f, release };
}

test("保存动作时切换地址，保留已写的发言，取消剩余动作和提醒", async () => {
  const { f, release } = await pendingActionSave();
  f.changeUrl("https://new.invalid");
  release.resolve();
  await idle(f.service);
  await setImmediate();
  assert.deepEqual(f.saved.get("A")!.games[0]!.events, [{ type: "say", text: "开场" }]);
  assert.equal(f.service.activity.getSnapshot()[0]?.status, "cancelled");
  assert.equal(f.service.getSnapshot().wakeScheduled, false);
  assert.equal(f.service.getSnapshot().retry?.kind, "model");
});

test("没有模型连接也可以重试保存已生成的动作", async () => {
  const f = fixture();
  await idle(f.service);
  let n = 0;
  f.onSave(async () => {
    if (++n === 2) {
      throw Error("保存失败");
    }
  });
  f.service.start(setup);
  await idle(f.service);
  f.removeGameModel();
  assert.equal(f.service.getSnapshot().retry?.kind, "save");
  f.service.retry();
  await idle(f.service);
  assert.equal(f.prompts.length, 1);
  assert.equal(f.saved.get("A")!.games[0]!.events.length, 1);
});

test("同一空间更新人物不清空运行记录，调试更新不通知战绩订阅", async () => {
  const f = fixture();
  await idle(f.service);
  f.service.start(setup);
  await idle(f.service);
  const before = f.service.getSnapshot();
  const runs = f.service.activity.getSnapshot();
  f.refreshPeople();
  await setImmediate();
  assert.equal(f.service.getSnapshot().scopeKey, before.scopeKey);
  assert.notEqual(f.service.getSnapshot().people, before.people);
  assert.equal(f.service.activity.getSnapshot(), runs);
  const entry = new MindReaderEntry(f.service);
  let updates = 0;
  const unsubscribe = entry.subscribe(() => updates++);
  const summary = entry.getSnapshot();
  entry.activity.clear();
  assert.equal(updates, 0);
  assert.equal(entry.getSnapshot(), summary);
  unsubscribe();
});

test("同一轮刷新人物后，原有工具能重新查询最新资料", async () => {
  const f = fixture();
  await idle(f.service);
  f.onRequest(async () => {
    if (f.prompts.length === 1) {
      f.refreshPeople();
      return toolOutput("after-refresh");
    }
    return reply();
  });
  f.service.start(setup);
  await idle(f.service);
  const result = JSON.parse(f.prompts[1]!).messages.at(-1);
  assert.equal(result.role, "tool");
  assert.match(result.content, /查询才能拿到的资料/);
});

test("动作写入时停止，失败后仅重试当前批次，不重新请求或恢复后续动作", async () => {
  const { f, release } = await pendingActionSave();
  f.service.stop();
  release.reject(Error("动作写入失败"));
  await idle(f.service);
  assert.equal(f.service.getSnapshot().error, "动作写入失败");
  assert.equal(f.service.getSnapshot().retry?.kind, "save");
  f.service.retry();
  await idle(f.service);
  assert.equal(f.prompts.length, 1);
  assert.deepEqual(f.saved.get("A")!.games[0]!.events, [{ type: "say", text: "开场" }]);
  assert.equal(f.service.getSnapshot().wakeScheduled, false);
  f.service.quit();
});

test("角色认输写入期间切换地址，保存成功后不再提供继续", async () => {
  const { f, release } = await pendingActionSave(modelOutput([{ type: "resign" }]));
  f.changeUrl("https://new.invalid");
  release.resolve();
  await idle(f.service);
  assert.equal(f.service.getSnapshot().games[0]?.result, "partnerResigned");
  assert.equal(f.service.getSnapshot().retry, undefined);
  assert.doesNotThrow(() => f.service.retry());
});

test("保存失败后删除连接，重试只保存失败的发言，不执行旧问题和提醒", async (t) => {
  const { f, release } = await pendingActionSave();
  t.after(() => f.service.quit());
  release.reject(Error("写入失败"));
  await idle(f.service);
  f.removeGameModel();
  f.service.retry();
  await idle(f.service);
  assert.equal(f.prompts.length, 1);
  assert.deepEqual(f.saved.get("A")!.games[0]!.events, [{ type: "say", text: "开场" }]);
  assert.equal(f.service.getSnapshot().wakeScheduled, false);
  assert.equal(f.service.getSnapshot().retry?.kind, "model");
});

test("玩家输入保存失败后删除连接，仍能单独保存玩家操作", async () => {
  const f = fixture();
  await idle(f.service);
  f.service.start(setup);
  await idle(f.service);
  f.onSave(async () => {
    throw Error("写入失败");
  });
  f.service.send({ type: "answer", text: "是" });
  await idle(f.service);
  f.removeGameModel();
  assert.equal(f.service.getSnapshot().retry?.kind, "save");
  f.onSave(async () => {});
  f.service.retry();
  await idle(f.service);
  assert.equal(f.saved.get("A")!.games[0]!.events.at(-1)?.type, "answer");
  assert.equal(f.prompts.length, 1);
});

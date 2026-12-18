import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { appData } from "../../../tests/fixtures/app-data.ts";
import { createStAiTransport } from "../../infrastructure/host/ai-transport.ts";
import { GameService } from "./game-service.ts";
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
function reply() {
  const content = JSON.stringify({ actions: [{ type: "question", text: "是动物吗？" }] });
  return new Response(
    "data: " +
      JSON.stringify({ choices: [{ delta: { content }, finish_reason: "stop" }] }) +
      "\n\ndata: [DONE]\n\n",
  );
}

function fixture() {
  const saved = new Map<string, GameData>();
  const prompts: string[] = [];
  let current = "A";
  let changed = () => {};
  let modelReply = async () => reply();
  let save = async () => {};
  const service = new GameService({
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
      getSnapshot: () => ({ defaultModelConnectionId: model.id, connections: [model] }),
      subscribe: () => () => {},
      getConnection: () => model,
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
        { name: "乙", id: "a", profileText: "搭档" },
      ],
      readRelationships: async () => [],
    }),
  });
  service.open();
  return {
    service,
    prompts,
    saved,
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

async function idle(service: GameService) {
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

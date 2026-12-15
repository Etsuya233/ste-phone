import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { setImmediate } from "node:timers/promises";
import { memoryDatabaseFixture } from "../../../tests/fixtures/memory-database.ts";
import { createStAiTransport } from "../../infrastructure/host/ai-transport.ts";
import { MemoryDatabaseProvider } from "../../infrastructure/ste-memory/memory-database-provider.ts";
import { PhoneDataService } from "../data-source/data-service.ts";
import type { DataChanges } from "../data-source/public.ts";
import { DiaryService } from "./diary-service.ts";
import { readDiaryData, type DiaryData } from "./diary.ts";

function fixture(t: TestContext) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const memory = memoryDatabaseFixture();
  memory.install();
  Object.assign(memory.api, {
    chat: {
      version: 1,
      readRecent: async () => ({
        chatIdentity: "chat-a",
        messages: [{ floor: 1, name: "小蓝", role: "user", content: "今天的聊天" }],
        cleaning: { enabled: true, ruleId: null, ruleName: null },
      }),
    },
  });
  const chat = { id: "A", name: "A" };
  const listeners = new Set<() => void>();
  const host = {
    getSnapshot: () => chat,
    subscribe: (cb: () => void) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };
  const data = new PhoneDataService(
    new MemoryDatabaseProvider(),
    {
      read: () => undefined,
      write: async () => {},
    },
    host,
    () => true,
  );
  const connection = {
    id: "test",
    name: "test",
    model: "test",
    baseUrl: "http://localhost",
    apiKey: "",
    customHeaders: {},
  };
  const inputs: string[] = [];
  let waitForModel: Promise<void> | undefined;
  let failSave = false;
  let failModel = false;
  let saved: DiaryData | undefined;
  const diary = new DiaryService({
    data,
    chat: host,
    storage: {
      read: () => saved ?? null,
      write: async (_, next) => {
        if (failSave) {
          throw new Error("磁盘失败");
        }
        saved = readDiaryData(structuredClone(next));
      },
    },
    connections: {
      getSnapshot: () => ({ connections: [connection], defaultModelConnectionId: "test" }),
      getConnection: () => connection,
      subscribe: () => () => {},
    },
    imageHub: { listImages: async () => [], generate: async () => [] },
    transport: createStAiTransport(() => ({}), {
      fetchImpl: async (_, options) => {
        const messages = JSON.parse(String(options?.body)).messages as {
          role: string;
          content: string;
        }[];
        inputs.push(messages.find((message) => message.role === "user")!.content);
        await waitForModel;
        const content = failModel
          ? "invalid"
          : JSON.stringify({ body: "晚风", imagePrompt: "图书馆" });
        const stream = [
          { delta: { content }, finish_reason: null },
          { delta: {}, finish_reason: "stop" },
        ]
          .map((choice) => "data: " + JSON.stringify({ choices: [choice] }) + "\n\n")
          .join("");
        return new Response(stream + "data: [DONE]\n\n");
      },
    }),
  });
  t.after(() => {
    diary.dispose();
    data.dispose();
    memory.dispose();
  });
  return {
    data,
    diary,
    memory,
    inputs,
    holdModel() {
      const gate = Promise.withResolvers<void>();
      waitForModel = gate.promise;
      return gate.resolve;
    },
    setSaveFailure(value: boolean) {
      failSave = value;
    },
    setModelFailure(value: boolean) {
      failModel = value;
    },
    reload() {
      for (const cb of listeners) {
        cb();
      }
    },
    async enable(...ids: string[]) {
      await diary.prepare();
      const { authors, data } = diary.getSnapshot();
      await diary.saveSettings(
        data.settings,
        authors.filter((a) => ids.includes(a.id)),
      );
    },
    change(time: string) {
      memory.db.prepare("UPDATE story_state SET current_time=?").run(time);
      memory.change();
    },
    finish() {
      memory.db.exec(
        `UPDATE chronicle SET end_time='2026-10-30 17:00:00' WHERE "$record_id"='event-1'`,
      );
      memory.change();
    },
    async flush() {
      t.mock.timers.tick(301);
      await setImmediate();
    },
  };
}

test("跨页读取纪要索引，取消订阅后不发布迟到的查询结果", async (t) => {
  const f = fixture(t);
  f.memory.db.exec(`WITH RECURSIVE ids(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM ids WHERE n<205)
    INSERT INTO chronicle("$record_id","$stable_id",start_time,end_time,related_characters)
    SELECT 'row-'||n, 'stable-'||n, '2026-10-30', '2026-10-30', '["red","blue"]' FROM ids`);
  const events: DataChanges[] = [];
  const stop = f.data.subscribeChanges((change) => events.push(change));
  await f.flush();
  const event = events[0]!;
  assert.equal(event.kind, "initial");
  assert.equal(event.current.chronicles.length, 205);
  assert.ok(
    event.current.chronicles.every(
      (item) => item.id.startsWith("stable-") && item.characterIds.length === 2,
    ),
  );
  const gate = Promise.withResolvers<void>();
  f.memory.deferQuery(() => gate.promise);
  f.finish();
  await f.flush();
  stop();
  gate.resolve();
  await f.flush();
  assert.equal(events.length, 1);
});

test("生成中新增的事件留给下一次，不会随前一篇一同标记为已写", async (t) => {
  const f = fixture(t);
  await f.enable("red");
  const release = f.holdModel();
  f.finish();
  f.change("2026-10-30 22:00:00");
  await f.flush();
  assert.equal(f.inputs.length, 1);
  f.memory.db.exec(
    `UPDATE chronicle SET start_time='2026-10-31 10:00',end_time='2026-10-31 10:30' WHERE "$record_id"='event-2'`,
  );
  f.change("2026-10-31 22:00");
  await f.flush();
  assert.equal(f.inputs.length, 1);
  release();
  await f.flush();
  assert.equal(f.inputs.length, 2);
  assert.match(f.inputs[1]!, /借出的笔记本/);
  assert.doesNotMatch(f.inputs[1]!, /图书馆里的约定/);
  assert.equal(f.diary.getSnapshot().data.entries.length, 2);
});

test("切换 Memory 实例时取消自动日记，迟到的正文不能写入新实例", async (t) => {
  const f = fixture(t);
  await f.enable("red");
  const release = f.holdModel();
  f.finish();
  f.change("2026-10-30 22:00");
  await f.flush();
  assert.equal(f.inputs.length, 1);
  f.memory.change({ available: false, spaceId: "different" });
  release();
  await f.flush();
  assert.equal(f.diary.getSnapshot().data.entries.length, 0);
  assert.equal(f.diary.getSnapshot().generation.status, "idle");
});

test("资料订阅按稳定身份合并通知，区分初始化、增删改和资料切换", async (t) => {
  const f = fixture(t);
  const events: DataChanges[] = [];
  const stop = f.data.subscribeChanges((event) => events.push(event));
  await f.flush();
  assert.equal(events[0]?.kind, "initial");
  f.finish();
  f.change("2026-10-30 21:59:00");
  await f.flush();
  assert.equal(events.length, 2);
  const change = events[1]!;
  assert.equal(change.kind, "changed");
  assert.equal(change.previousWorldTime, "2026-10-30 16:45:00");
  assert.deepEqual(change.added[0]?.characterIds, ["blue", "red"]);
  f.memory.db.exec(`UPDATE chronicle SET related_characters='["blue"]'`);
  f.memory.change();
  await f.flush();
  const edited = events[2]!;
  assert.equal(edited.kind, "changed");
  assert.equal(edited.updated[0]?.id, "event-1");
  f.memory.db.exec("DELETE FROM chronicle");
  f.memory.change();
  await f.flush();
  const removed = events[3]!;
  assert.equal(removed.kind, "changed");
  assert.deepEqual(removed.removedIds, ["event-1"]);
  f.memory.change({ chatIdentity: "chat-b" });
  await f.flush();
  assert.equal(events[4]?.kind, "initial");
  stop();
  f.memory.change();
  await f.flush();
  assert.equal(events.length, 5);
  assert.equal(f.memory.stats.reads, 0);
});

test("只给相关且启用的作者写作，22 点串行生成，不切换手动作者，重载不重复", async (t) => {
  const f = fixture(t);
  await f.enable("red", "another-red", "blue");
  await f.diary.selectAuthor("another-red");
  f.finish();
  f.change("2026-10-30 21:59:00");
  await f.flush();
  assert.equal(f.inputs.length, 0);
  f.change("2026-10-30 22:00:00");
  await f.flush();
  const { data, automationError } = f.diary.getSnapshot();
  assert.ifError(automationError);
  assert.deepEqual(data.entries.map((entry) => entry.author.id).sort(), ["blue", "red"]);
  assert.equal(data.author?.id, "another-red");
  assert.equal(f.inputs.length, 2);
  assert.match(f.inputs[0]!, /图书馆里的约定/);
  assert.ok(JSON.parse(f.inputs[0]!).有效信息差);
  assert.doesNotMatch(f.inputs[0]!, /借出的笔记本/);
  f.reload();
  f.change("2026-10-30 23:59:00");
  await f.flush();
  assert.equal(f.inputs.length, 2);
});

test("跨天补写忽略启用前旧事，不带次日场景和聊天，保存失败原文重试", async (t) => {
  const f = fixture(t);
  f.finish();
  f.change("2026-10-30 22:00:00");
  await f.enable("red");
  await f.flush();
  assert.equal(f.inputs.length, 0);
  f.memory.db
    .exec(`UPDATE chronicle SET start_time='2026-10-30 22:15:00',end_time='2026-10-30 22:30:00'
    WHERE "$record_id"='event-2'`);
  f.setSaveFailure(true);
  f.change("2026-10-31 08:00:00");
  await f.flush();
  const failed = f.diary.getSnapshot();
  assert.ifError(failed.automationError);
  assert.equal(failed.generation.status, "save-error");
  assert.deepEqual(failed.data.automation?.[0]?.recordedIds, ["event-1"]);
  assert.match(f.inputs[0]!, /借出的笔记本/);
  assert.doesNotMatch(
    f.inputs[0]!,
    /今天的聊天|学校图书馆|图书馆里的约定|正在准备周五的朗读会|有效信息差/,
  );
  f.setSaveFailure(false);
  await f.diary.retrySave();
  assert.equal(f.inputs.length, 1);
  const { data } = f.diary.getSnapshot();
  assert.equal(data.entries[0]?.worldTime, "2026-10-30 23:59:59");
  assert.deepEqual(data.automation?.[0]?.recordedIds, ["event-1", "event-2"]);
});

test("模型失败后保留素材，显式重试，已写过当晚的新事件留到次日晚", async (t) => {
  const f = fixture(t);
  await f.enable("red");
  f.setModelFailure(true);
  f.finish();
  f.change("2026-10-30 22:00:00");
  await f.flush();
  assert.ok(f.diary.getSnapshot().automationError);
  assert.equal(f.diary.getSnapshot().data.entries.length, 0);
  f.setModelFailure(false);
  f.diary.retryAutomation();
  await f.flush();
  f.memory.db.exec(
    `UPDATE chronicle SET start_time='2026-10-30 22:00:00', end_time='2026-10-30 22:30:00' WHERE "$record_id"='event-2'`,
  );
  f.change("2026-10-30 23:00:00");
  await f.flush();
  assert.equal(f.inputs.length, 2);
  f.change("2026-10-31 22:00:00");
  await f.flush();
  assert.equal(f.inputs.length, 3);
  assert.match(f.inputs[2]!, /上一篇日记.*晚风/);
  assert.doesNotMatch(f.inputs[2]!, /图书馆里的约定/);
});

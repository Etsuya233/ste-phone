import assert from "node:assert/strict";
import { test } from "node:test";
import { memoryDatabaseFixture } from "../../../tests/fixtures/memory-database.ts";
import { MemoryDatabaseProvider } from "./memory-database-provider.ts";
import { PhoneDataService } from "../../apps/data-source/data-service.ts";

import { DatabaseWorkspace } from "../../apps/database/database-workspace.ts";

function fixture() {
  const memory = memoryDatabaseFixture();
  memory.install();
  const provider = new MemoryDatabaseProvider();
  const source = new PhoneDataService(
    provider,
    {
      read: () => undefined,
      write: async () => {
        throw new Error("测试不写入人物资料");
      },
    },
    { getSnapshot: () => null, subscribe: () => () => {} },
    () => true,
  );
  const database = new DatabaseWorkspace(source);
  return {
    memory,
    database,
    source,
    dispose() {
      source.dispose();
      database.dispose();
      memory.dispose();
    },
  };
}

test("Memory chat capability is required and forwards only cleaned public messages", async () => {
  const f = fixture();
  try {
    const context = f.source.getSnapshot().context;
    const request = { chatIdentity: context.chatIdentity, scopeId: context.scopeId, count: 20 };
    await assert.rejects(f.source.readRecentChat(request), /chat v1/);
    let received: unknown;
    Object.assign(f.memory.api, {
      chat: {
        version: 1,
        async readRecent(input: { chatIdentity: string; count: number }) {
          received = input;
          return {
            chatIdentity: input.chatIdentity,
            messages: [{ floor: 4, name: "角色", role: "assistant", content: "清洗后的正文" }],
            cleaning: { enabled: true, ruleId: "rule", ruleName: "正文规则" },
          };
        },
      },
    });
    const snapshot = await f.source.readRecentChat(request);
    assert.deepEqual(received, { chatIdentity: context.chatIdentity, count: 20 });
    assert.equal(snapshot.messages[0]!.content, "清洗后的正文");
    assert.equal(snapshot.cleaning.ruleName, "正文规则");
    assert.equal(f.memory.stats.reads, 0);
    assert.equal(f.memory.stats.describes, 0);
    assert.equal(f.memory.stats.queries.length, 0);
  } finally {
    f.dispose();
  }
});

test("data notifications mark results stale without reading records or rebuilding views", async () => {
  const f = fixture();
  try {
    await f.database.load();
    await f.database.execute();
    assert.equal(f.memory.stats.registrations, 1);
    const describes = f.memory.stats.describes;
    f.memory.db.exec("UPDATE characters SET name='新名字' WHERE \"$record_id\"='red'");
    f.memory.change();
    assert.equal(f.database.getState().editor.resultStale, true);
    assert.equal(f.memory.stats.describes, describes);
    assert.equal(f.memory.stats.registrations, 1);
    const current = await f.database.query('SELECT name FROM characters WHERE "$record_id" = :id', {
      id: "red",
    });
    assert.equal(current.rows[0]![0], "新名字");
    assert.equal(f.memory.stats.registrations, 1);
    assert.equal(f.memory.stats.reads, 0);
    f.memory.setDescription({ ...f.memory.description, schemaKey: "schema-v2" });
    f.memory.change();
    await f.database.load();
    assert.equal(f.memory.stats.registrations, 2);
    await f.database.execute();
    assert.equal(f.database.getState().editor.resultStale, false);
  } finally {
    f.dispose();
  }
});

test("late query responses are discarded across chats sharing a scope and editor sessions restore", async () => {
  const f = fixture();
  try {
    await f.database.load();
    f.database.edit({
      sql: "SELECT name FROM characters",
      search: "人物",
      scroll: { sql: 42 },
    });
    let release!: () => void;
    f.memory.deferQuery(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const old = f.database.execute();
    await new Promise((resolve) => setImmediate(resolve));
    f.memory.change({ chatIdentity: "chat-b", chatName: "B" });
    f.database.edit({ sql: "SELECT 2", search: "B" });
    release();
    await old;
    assert.equal(f.database.getState().editor.result, null);
    assert.equal(f.database.getState().editor.sql, "SELECT 2");
    f.memory.change({ chatIdentity: "chat-a", chatName: "A" });
    assert.equal(f.database.getState().editor.search, "人物");
    assert.equal(f.database.getState().editor.scroll.sql, 42);
    assert.equal(f.database.getState().editor.sql, "SELECT name FROM characters");
    assert.equal(f.database.getState().editor.running, false);
  } finally {
    f.dispose();
  }
});

test("switching chats releases query rows while keeping SQL drafts and editor navigation", async () => {
  const f = fixture();
  try {
    f.database.edit({ tab: "sql", sql: "SELECT 42", scroll: { sql: 24 } });
    await f.database.execute();
    assert.deepEqual(f.database.getState().editor.result?.rows, [[42]]);
    f.memory.change({ chatIdentity: "chat-b" });
    assert.equal(f.database.getState().editor.result, null);
    f.database.edit({ sql: "SELECT 7" });
    f.memory.change({ chatIdentity: "chat-a" });
    const editor = f.database.getState().editor;
    assert.equal(editor.sql, "SELECT 42");
    assert.equal(editor.tab, "sql");
    assert.equal(editor.scroll.sql, 24);
    assert.equal(editor.result, null);
    assert.equal(editor.resultStale, false);
    assert.equal(editor.running, false);
    await f.database.execute();
    assert.deepEqual(f.database.getState().editor.result?.rows, [[42]]);
  } finally {
    f.dispose();
  }
});
test("character queries paginate and do not load unrelated tables", async () => {
  const f = fixture();
  try {
    const insert = f.memory.db.prepare(
      'INSERT INTO characters ("$record_id","$stable_id","$created_at",name,personality,background,current_status) VALUES(?,?,?,?,?,?,?)',
    );
    for (let index = 0; index < 405; index++) {
      insert.run(
        `extra-${index}`,
        `extra-${index}`,
        "2026-10-30",
        `人物${index}`,
        "性格",
        "经历",
        "近况",
      );
    }
    const people = await f.source.readCharacters(f.source.getSnapshot().context);
    assert.equal(people.length, 408);
    assert.equal(
      f.memory.stats.queries.filter((sql) => /FROM "?characters"?/i.test(sql)).length,
      3,
    );
    assert.equal(
      f.memory.stats.queries.some((sql) => /custom_notes|items|chronicle/.test(sql)),
      false,
    );
    assert.equal(f.memory.stats.reads, 0);
    const queries = f.memory.stats.queries.length;
    f.memory.change();
    assert.equal(f.memory.stats.queries.length, queries);
  } finally {
    f.dispose();
  }
});

test("missing database capability is explicit and leaves legacy read unused", async () => {
  const memory = memoryDatabaseFixture();
  memory.install();
  globalThis.STE_MEMORY_API = { ...memory.api, database: undefined };
  const provider = new MemoryDatabaseProvider();
  assert.equal(provider.getContext().available, false);
  assert.match(provider.getContext().message!, /database v1/);
  await assert.rejects(provider.describe(), /database v1/);
  assert.equal(memory.stats.reads, 0);
  memory.dispose();
});

test("database reload and A to B to A register again even when schema is unchanged", async () => {
  const f = fixture();
  try {
    await f.database.load();
    f.memory.setDescription({ ...f.memory.description, databaseKey: "db-reloaded" });
    f.memory.change();
    await f.database.load();
    assert.equal(f.memory.stats.registrations, 2);
    f.memory.change({ chatIdentity: "chat-b" });
    f.memory.setDescription({ ...f.memory.description, databaseKey: "db-b" });
    await f.database.load();
    f.memory.change({ chatIdentity: "chat-a" });
    f.memory.setDescription({ ...f.memory.description, databaseKey: "db-a-loaded-again" });
    await f.database.load();
    assert.equal(f.memory.stats.registrations, 4);
  } finally {
    f.dispose();
  }
});

test("public data reads own no editor state and remain available after workspace disposal", async () => {
  const f = fixture();
  try {
    f.database.edit({ sql: "SELECT 42", search: "保留搜索", scroll: { sql: 90 } });
    const editor = f.database.getState().editor;
    const snapshot = f.source.getSnapshot();
    assert.equal(f.source.getSnapshot(), snapshot);
    const people = await f.source.readCharacters(snapshot.context);
    assert.ok(Object.isFrozen(people));
    const schema = await f.source.describe(snapshot.context);
    assert.ok(Object.isFrozen(schema.objects));
    assert.equal(f.database.getState().editor, editor);
    f.database.dispose();
    const result = await f.source.query({ ...snapshot.context, sql: "SELECT 42" });
    assert.equal(result.rows[0]![0], 42);
    assert.ok(Object.isFrozen(result.rows[0]));
    assert.equal(f.source.getSnapshot(), f.source.getSnapshot());
  } finally {
    f.dispose();
  }
});

test("public requests reject a different chat even when it shares the active memory scope", async () => {
  const f = fixture();
  try {
    const request = { ...f.source.getSnapshot().context, chatIdentity: "another-chat" };
    await assert.rejects(f.source.describe(request), /聊天已变化/);
    await assert.rejects(f.source.query({ ...request, sql: "SELECT 42" }), /聊天已变化/);
    await assert.rejects(f.source.readCharacters(request), /聊天已变化/);
    assert.equal(f.memory.stats.describes, 0);
    assert.equal(f.memory.stats.queries.length, 0);
    const active = f.source.getSnapshot().context;
    await f.source.describe(active);
    await assert.rejects(f.source.describe({ ...active, scopeId: "other-space" }), /聊天已变化/);
  } finally {
    f.dispose();
  }
});

test("same-chat updates mark an in-flight editor result stale without cancelling its query", async () => {
  const f = fixture();
  try {
    await f.database.load();
    let release!: () => void;
    f.memory.deferQuery(
      () =>
        new Promise<void>((done) => {
          release = done;
        }),
    );
    const pending = f.database.execute();
    await new Promise((done) => setImmediate(done));
    const previous = f.source.getSnapshot();
    const notifications: number[] = [];
    const unsubscribe = f.source.subscribe(() =>
      notifications.push(f.source.getSnapshot().revision),
    );
    f.memory.change();
    unsubscribe();
    assert.deepEqual(notifications, [previous.revision + 1]);
    release();
    await pending;
    assert.notEqual(f.database.getState().editor.result, null);
    assert.equal(f.database.getState().editor.resultStale, true);
    assert.equal(f.database.getState().editor.queryError, null);
    const describes = f.memory.stats.describes;
    await f.database.load(true);
    assert.equal(f.memory.stats.describes, describes + 1);
  } finally {
    f.dispose();
  }
});

test("missing stable identity capability exposes an upgrade requirement without querying Memory", async () => {
  const f = fixture();
  try {
    Object.assign(f.memory.api, { identity: undefined });
    f.memory.change();
    assert.equal(f.source.getSnapshot().context.available, false);
    assert.match(f.source.getSnapshot().context.message!, /identity v1.*升级 Memory/);
    await assert.rejects(f.source.describe(f.source.getSnapshot().context), /identity v1/);
    assert.equal(f.memory.stats.describes, 0);
  } finally {
    f.dispose();
  }
});

test("stable source identities remain separate from imported space and record query bindings", async () => {
  const f = fixture();
  try {
    const before = f.memory.description;
    f.memory.setDescription({
      ...before,
      space: { ...before.space, id: "imported-space" },
      schemaKey: "imported-schema",
    });
    f.memory.db.exec(`UPDATE characters SET "$record_id"='imported-red' WHERE "$record_id"='red'`);
    f.memory.change({ spaceId: "imported-space" });
    const scope = f.source.getSnapshot().context;
    const schema = await f.source.describe(scope);
    assert.equal(schema.scopeId, "imported-space");
    assert.equal(schema.stableScopeId, before.space.stableId);
    const result = await f.source.query({
      ...scope,
      sql: 'SELECT "$record_id","$stable_id" FROM characters WHERE "$stable_id"=:id',
      params: { id: "red" },
    });
    assert.deepEqual(result.rows, [["imported-red", "red"]]);
    const people = await f.source.readCharacters(scope);
    assert.ok(people.some((person) => person.id === "red"));
    await assert.rejects(
      f.source.describe({ ...scope, scopeId: before.space.stableId }),
      /聊天已变化/,
    );
  } finally {
    f.dispose();
  }
});

test("retired SQL explains migration and preserves the draft and last successful result", async () => {
  const f = fixture();
  try {
    f.database.edit({ sql: "SELECT 42" });
    await f.database.execute();
    const sql = "SELECT * FROM phone_characters";
    f.database.edit({ sql });
    await f.database.execute();
    const editor = f.database.getState().editor;
    assert.equal(editor.sql, sql);
    assert.deepEqual(editor.result?.rows, [[42]]);
    assert.match(editor.queryError!, /旧版别名.*characters/);
    f.database.edit({ sql: "SELECT * FROM unknown_table" });
    await f.database.execute();
    assert.doesNotMatch(f.database.getState().editor.queryError!, /旧版别名/);
  } finally {
    f.dispose();
  }
});

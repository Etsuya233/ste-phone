import assert from "node:assert/strict";
import test from "node:test";
import { previewStory } from "../../../docs/ui/preview-story.ts";
import { memoryDatabaseFixture } from "../../../tests/fixtures/memory-database.ts";
import { MemoryDatabaseProvider } from "../../infrastructure/ste-memory/memory-database-provider.ts";
import { PhoneDataService } from "./data-service.ts";
import type { CharacterOverrides } from "./character-overrides.ts";

function setup(t: test.TestContext, base = previewStory("related")) {
  const memory = memoryDatabaseFixture(base);
  memory.install();
  let overrides: CharacterOverrides | undefined;
  const data = new PhoneDataService(
    new MemoryDatabaseProvider(),
    {
      read: () => overrides,
      write: async (_, value) => {
        overrides = value;
      },
    },
    { getSnapshot: () => ({ id: "st-chat-a", name: "A" }), subscribe: () => () => {} },
    () => true,
  );
  t.after(() => {
    data.dispose();
    memory.dispose();
  });
  return { data, memory, scope: data.getSnapshot().context };
}

test("十类资料、稳定身份和自定义表可以独立浏览，源表保留原值", async (t) => {
  const { data, memory, scope } = setup(t);
  const catalog = await data.catalog(scope);
  assert.equal(catalog.length, 11);
  assert.deepEqual(
    catalog.filter((c) => c.error),
    [],
  );
  assert.ok(memory.stats.queries.every((sql) => sql.includes("count(*)")));
  assert.equal((await data.readItems({ ...scope, holderIds: ["blue"] }))[0]?.locationId, "library");
  assert.deepEqual(
    (await data.readImportantEvents({ ...scope, characterIds: ["blue"] }))[0]?.locationIds,
    ["library"],
  );
  assert.equal(
    (await data.readRelatedBackground({ ...scope, participantIds: ["blue"] })).locations?.[0]?.name,
    "学校图书馆",
  );
  const [entry] = await data.readChronicles({ ...scope, ids: ["event-1"] });
  assert.deepEqual(entry?.locationIds, ["library"]);
  assert.match(entry!.keyDialogue!, /小蓝：/);
  const version = data.captureVersion(scope);
  await data.saveCharacter(scope, "st-chat-a", "blue", { name: "新名字" });
  assert.throws(() => data.assertVersion(scope, version), /变化/);
  const found = await data.browse({ ...scope, query: "新名字" });
  assert.ok(
    found.records.some(
      (r) =>
        r.table === "items" &&
        r.fields.some((f) => f.links.some((l) => l.id === "blue" && l.title === "新名字")),
    ),
  );
  assert.ok(found.records.some((r) => r.table === "relationships" && r.title.includes("新名字")));
  const page = await data.records({ ...scope, table: "characters", offset: 0, limit: 5 });
  assert.equal(page.rows.find((r) => r.$stable_id === "blue")?.name, "小蓝");
  assert.equal(memory.stats.reads, 0);
  await assert.rejects(data.records({ ...scope, table: "foo", offset: 0, limit: 1 }), /缺少/);
});

test("缺物品表与字段不兼容不阻塞人物列表和可见原文", async (t) => {
  const base = previewStory("related");
  const { data, scope } = setup(t, {
    ...base,
    tables: base.tables.filter((t) => t.key !== "items"),
    fields: base.fields.map((f) =>
      f.id === "relationships.summary" ? { ...f, type: "short_text" } : f,
    ),
  });
  const tables = await data.catalog(scope);
  assert.equal(tables.find((t) => t.key === "items")?.count, null);
  assert.match(tables.find((t) => t.key === "relationships")!.error!, /类型/);
  assert.ok((await data.readCharacters(scope)).length > 0);
  assert.ok((await data.browse({ ...scope, table: "relationships" })).records.length);
  await assert.rejects(data.readRelationships(scope), /类型/);
});

test("筛选条件在跨越异步结构检查前固定，已取消的搜索不继续读表", async (t) => {
  const { data, memory, scope } = setup(t);
  const filter = { ...scope, ids: ["event-1"], limit: 1 };
  const result = data.readChronicles(filter);
  filter.ids[0] = "event-2";
  filter.limit = 0;
  assert.deepEqual(
    (await result).map((entry) => entry.id),
    ["event-1"],
  );
  const before = memory.stats.queries.length;
  await assert.rejects(
    data.browse({ ...scope, query: "小红", signal: AbortSignal.abort() }),
    /abort/i,
  );
  assert.equal(memory.stats.queries.length, before);
});

test("同聊天更新和切走再切回都不能发布迟到结果", async (t) => {
  const { data, scope, memory } = setup(t);
  for (const changed of [false, true]) {
    const ready = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    memory.deferQuery(() => {
      ready.resolve();
      return release.promise;
    });
    const pending = data.readCharacters(scope);
    await ready.promise;
    if (changed) {
      memory.change({ chatIdentity: "chat-b" });
    }
    memory.change({ chatIdentity: "chat-a" });
    release.resolve();
    await assert.rejects(pending, /变化/);
  }
  const people = await data.readCharacters(scope);
  memory.db.exec("UPDATE characters SET name='后续名字'");
  memory.change();
  assert.notEqual(people[0]?.name, "后续名字");
  assert.equal((await data.readCharacters(scope))[0]?.name, "后续名字");
  assert.equal(memory.stats.registrations, 1);
});

test("五千条纪要按条件取最近五条，索引不读取正文，搜索可达后续页", async (t) => {
  const { data, scope, memory } = setup(t, previewStory(null));
  memory.db.exec(`WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<5000)
 INSERT INTO chronicle("$record_id","$stable_id","$created_at","$updated_at",summary,details,start_time,end_time,related_characters)
 SELECT 'instance'||i,printf('r%04d',i),'2027','2027','纪要'||i,'内容'||i,'2027-01-01 00:00:00','2027-01-02 00:00:00','["red"]' FROM n`);
  const filter = { ...scope, endedBy: "2027-01-03 00:00:00" };
  const latest = await data.readChronicles({
    ...filter,
    characterIds: ["red"],
    order: "endTimeDesc",
    limit: 5,
  });
  assert.deepEqual(
    latest.map((r) => r.id),
    ["r5000", "r4999", "r4998", "r4997", "r4996"],
  );
  assert.equal(memory.stats.queries.filter((sql) => sql.includes('FROM "chronicle"')).length, 1);
  memory.stats.queries.length = 0;
  const index = await data.readChronicleIndex(filter);
  assert.ok(index.length >= 5000);
  assert.ok(memory.stats.queries.every((sql) => !sql.includes("details")));
  assert.equal(
    (await data.browse({ ...scope, table: "chronicle", query: "内容5000" })).records[0]?.id,
    "r5000",
  );
});

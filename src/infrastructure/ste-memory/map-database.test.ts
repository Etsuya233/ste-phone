import { createPreviewMemory } from "../../../docs/ui/data-source-fixture.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { memoryDatabaseFixture } from "../../../tests/fixtures/memory-database.ts";
import { memorySnapshotFixture } from "../../../tests/fixtures/memory-snapshot.ts";
import { mapMemoryDatabase } from "./map-database.ts";
import { MemoryDatabaseProvider } from "./memory-database-provider.ts";

test("source metadata preserves raw keys, system columns and current reference strategies", () => {
  const f = memoryDatabaseFixture();
  try {
    const schema = mapMemoryDatabase(f.description);
    assert.deepEqual(
      schema.objects.map((object) => object.name),
      f.description.tables.map((table) => table.key),
    );
    for (const object of schema.objects) {
      assert.equal(object.kind, "table");
      assert.deepEqual(
        object.columns.map((column) => column.name),
        f.description.columns[object.name],
      );
      assert.ok(!("rows" in object));
      assert.ok(!("select" in object));
      assert.ok(!("prompt" in object.table!));
    }
    const leads = schema.objects.find((object) => object.name === "relationships")!;
    assert.deepEqual(leads.table!.displayStrategy, {
      type: "template",
      template: "{relationships.character_a} / {relationships.character_b}",
    });
    const related = schema.objects
      .find((object) => object.name === "chronicle")!
      .columns.find((column) => column.name === "related_characters")!;
    assert.equal(related.field?.type, "multi_reference");
    assert.deepEqual(related.reference, {
      table: "characters",
      column: "$record_id",
      multiple: true,
    });
    const custom = schema.objects.find((object) => object.name === "custom_notes")!;
    assert.equal(custom.columns.find((column) => column.name === "active")!.type, "INTEGER");
    assert.equal(custom.columns.find((column) => column.name === "score")!.type, "REAL");
    assert.equal(
      custom.columns.some((column) => column.name === "archived"),
      false,
    );
  } finally {
    f.dispose();
  }
});

test("provider registers an empty namespace and reads public tables without a snapshot", async () => {
  const f = memoryDatabaseFixture();
  try {
    f.install();
    const provider = new MemoryDatabaseProvider();
    const schema = await provider.describe();
    await provider.register(schema);
    assert.equal(f.stats.registrations, 1);
    assert.equal(
      f.db.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE type='view'").get()!.n,
      0,
    );
    const rows = await provider.query(schema, 'SELECT date("current_time") FROM story_state');
    assert.deepEqual(rows.rows, [["2026-10-30"]]);
    const custom = await provider.query(schema, "SELECT tags FROM custom_notes");
    assert.deepEqual(custom.rows, [['["线索","校园"]']]);
    assert.equal(f.stats.reads, 0);
  } finally {
    f.dispose();
  }
});

test("real source names can use previous alias prefixes and SQL punctuation", () => {
  const original = memorySnapshotFixture();
  const f = memoryDatabaseFixture({
    ...original,
    tables: original.tables.map((table) =>
      table.key === "custom_notes" ? { ...table, key: 'src_笔"记' } : table,
    ),
    fields: original.fields.map((field) =>
      field.key === "score" ? { ...field, key: "_phone_score" } : field,
    ),
  });
  try {
    const notes = mapMemoryDatabase(f.description).objects.find((obj) => obj.name === 'src_笔"记')!;
    assert.equal(notes.columns.find((col) => col.name === "_phone_score")!.type, "REAL");
  } finally {
    f.dispose();
  }
});

test("raw references to disabled target tables remain queryable with explicit metadata", () => {
  const snapshot = memorySnapshotFixture();
  const f = memoryDatabaseFixture({
    ...snapshot,
    tables: snapshot.tables.map((table) =>
      table.key === "characters" ? { ...table, enabled: false } : table,
    ),
  });
  try {
    const schema = mapMemoryDatabase(f.description);
    const owner = schema.objects
      .find((object) => object.name === "items")!
      .columns.find((column) => column.name === "owner")!;
    assert.match(owner.description, /目标表未公开/);
    assert.equal(owner.reference, undefined);
    assert.equal(owner.field?.referenceTableId, "table-characters");
    assert.equal(
      schema.objects.some((object) => object.name === "characters"),
      false,
    );
    assert.equal(f.db.prepare("SELECT owner FROM items").get()!.owner, "blue");
  } finally {
    f.dispose();
  }
});

test("SQLite WASM preview reads the full story preset through the same read-only namespace", async () => {
  const api = createPreviewMemory("related");
  globalThis.window = new EventTarget() as unknown as Window & typeof globalThis;
  globalThis.STE_MEMORY_API = api;
  const provider = new MemoryDatabaseProvider();
  const schema = await provider.describe();
  assert.equal(schema.objects.length, 11);
  await provider.register(schema);
  const reader = provider.openReader(schema, (sql, params) => provider.query(schema, sql, params));
  const story = await reader.story();
  assert.equal(story.recap?.coveredSummaryId, "summary-1");
  assert.deepEqual(
    story.summaries.map((item) => item.id),
    ["summary-2"],
  );
  assert.equal((await reader.rows("items", { characterIds: ["blue"] }))[0]!.name, "蓝色笔记本");
  const notes = await reader.page({ table: "custom_notes", limit: 1, offset: 0 });
  const row = notes.rows[0]!;
  assert.deepEqual([row.score, row.count, row.active], [9.5, 2, 1]);
  await assert.rejects(provider.query(schema, "UPDATE characters SET name='test'"));
  assert.equal(await reader.count("characters"), 4);
});

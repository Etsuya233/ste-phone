import { appData, storyWithSummary } from "../../../tests/fixtures/app-data.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { createMapStoryReader } from "./map-tool-story.ts";
import type { DatabaseSchema } from "../data-source/public.ts";

test("default story reading exposes every public table and its stable record identity", async () => {
  const queried: string[] = [];
  const schema: DatabaseSchema = {
    sourceId: "memory",
    scopeId: "instance",
    stableScopeId: "stable",
    name: "资料",
    schemaVersion: 1,
    schemaKey: "schema",
    databaseKey: "db",
    objects: [{ name: "setting_archive", kind: "table", description: "设定集", columns: [] }],
  };
  const data = appData({
    identity: async () => schema,
    directory: async () => schema,
    readStoryContext: async () => storyWithSummary("剧情回顾"),
    records: async ({ table, limit, offset }) => {
      if (!schema.objects.some((item) => item.name === table)) {
        throw new Error("表不存在");
      }
      queried.push(table);
      assert.equal(limit, 1);
      return {
        table,
        offset,
        nextOffset: null,
        rows: [{ $stable_id: "stable-library", name: "图书馆" }],
      };
    },
  });
  const reader = createMapStoryReader(data, new AbortController().signal);
  assert.deepEqual(
    (await reader.directory()).tables.map((table) => table.name),
    ["setting_archive"],
  );
  assert.deepEqual(queried, []);
  await assert.rejects(reader.records("src_setting_archive", 1, 0), /不存在/);
  assert.deepEqual(queried, []);
  const page = await reader.records("setting_archive", 1, 0);
  assert.equal(queried[0], "setting_archive");
  assert.deepEqual(page.rows, [{ $stable_id: "stable-library", name: "图书馆" }]);
  assert.deepEqual([...reader.memoryIds], ["stable-library"]);
  assert.match((await reader.summary()).summary, /剧情回顾/);
  await assert.rejects(reader.records("setting_archive", 51, 0), /分页/);
  Object.assign(schema, { databaseKey: "new" });
  await assert.rejects(reader.directory(), /资料空间已变化/);
});

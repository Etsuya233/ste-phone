import assert from "node:assert/strict";
import test from "node:test";
import { memoryDatabaseFixture } from "../../../tests/fixtures/memory-database.ts";
import { previewStory } from "../../../docs/ui/preview-story.ts";
import { MemoryDatabaseProvider } from "../../infrastructure/ste-memory/memory-database-provider.ts";
import { PhoneDataService } from "./data-service.ts";
import { formatStoryContext } from "./public.ts";

function setup(t: test.TestContext, mode = "related") {
  const memory = memoryDatabaseFixture(previewStory(mode));
  memory.install();
  const data = new PhoneDataService(
    new MemoryDatabaseProvider(),
    { read: () => undefined, write: async () => {} },
    { getSnapshot: () => null, subscribe: () => () => {} },
    () => true,
  );
  t.after(() => {
    data.dispose();
    memory.dispose();
  });
  return { data, db: memory.db, scope: data.getSnapshot().context };
}
test("前情按创建时间和稳定 ID 判断边界，原始总结和全部信息差仍可浏览", async (t) => {
  const { data, db, scope } = setup(t);
  db.exec(`UPDATE chronicle SET plot_summary='instance-summary-1' WHERE "$stable_id"='event-2'`);
  const context = await data.readStoryContext(scope);
  assert.equal(context.recap?.coveredSummaryId, "summary-1");
  assert.deepEqual(
    context.summaries.map((s) => s.id),
    ["summary-2"],
  );
  assert.deepEqual(
    context.chronicles.map((s) => s.id),
    ["event-1"],
  );
  assert.equal((await data.readPlotSummaries(scope)).length, 2);
  const output = formatStoryContext(context);
  assert.match(output, /【前情提要】[^]*校刊发稿[^]*图书馆里的约定/);
  assert.doesNotMatch(output, /文学社成立|借出的笔记本/);
  db.exec("UPDATE plot_recap SET covered_summary='instance-summary-2'");
  assert.equal((await data.readStoryContext(scope)).summaries.length, 0);
  db.exec("DELETE FROM plot_recap");
  assert.equal((await data.readStoryContext(scope)).summaries.length, 2);
  assert.equal((await data.readInformationGaps(scope)).length, 2);
  const gaps = await data.readActiveInformationGaps(scope);
  assert.ok(gaps.available);
  assert.deepEqual(
    gaps.records.map((g) => g.characterIds),
    [["red", "blue"]],
  );
  assert.match(gaps.records[0]!.knowledge!, /还不知道/);
  db.exec("UPDATE information_gap SET status='已失效'");
  assert.deepEqual(await data.readActiveInformationGaps(scope), { available: true, records: [] });
});
test("旧空间与正常空表分别报告，未总结纪要跨页保留", async (t) => {
  const { data, db, scope } = setup(t, "legacy");
  assert.equal((await data.readActiveInformationGaps(scope)).available, false);
  const insert = db.prepare(
    `INSERT INTO chronicle("$record_id","$stable_id",summary,details) VALUES(?,?,?,?)`,
  );
  for (let i = 0; i < 205; i++) {
    insert.run("c" + i, "c" + i, "纪要" + i, "内容" + i);
  }
  const result = await data.readStoryContext(scope);
  assert.equal(result.recapAvailable, false);
  assert.equal(result.chronicles.length, 207);
  assert.match(formatStoryContext(result), /内容204/);
  db.exec("DELETE FROM chronicle;DELETE FROM plot_summaries;");
  assert.equal(formatStoryContext(await data.readStoryContext(scope)), "");
});
test("多条提要、无效覆盖边界或纪要归属须报告记录", async (t) => {
  const { data, db, scope } = setup(t);
  db.exec(`INSERT INTO plot_recap("$stable_id",details) VALUES('other','重复')`);
  await assert.rejects(data.readStoryContext(scope), /多条.*other/);
  db.exec(
    `DELETE FROM plot_recap WHERE "$stable_id"='other';UPDATE plot_recap SET covered_summary='missing'`,
  );
  await assert.rejects(data.readStoryContext(scope), /覆盖目标.*recap/);
  db.exec("UPDATE chronicle SET plot_summary='missing'");
  await assert.rejects(data.readStoryContext(scope), /不存在.*event/);
});

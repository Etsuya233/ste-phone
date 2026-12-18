import assert from "node:assert/strict";
import test from "node:test";
import { emptyGameData } from "../../apps/mind-reader/game-records.ts";
import { createStGameStorage } from "./game-storage.ts";
import { storageFixture } from "./storage-fixture.ts";

test("读心术按聊天与资料空间隔离，同时写入不覆盖其他数据块", async () => {
  const fixture = storageFixture({ diary: { version: 1, entries: [] } });
  const storage = createStGameStorage(fixture.metadata);
  const first = emptyGameData();
  first.games.push({
    id: "match",
    createdAt: 123,
    player: { id: "a", name: "玩家" },
    partner: { id: "b", name: "搭档" },
    category: "不限范围",
    events: [{ type: "question", text: "它有生命吗？" }],
  });
  const second = emptyGameData();
  assert.equal(storage.read(fixture.id, "space-a"), null);
  await Promise.all([
    storage.write(fixture.id, "space-a", first),
    storage.write(fixture.id, "space-b", second),
  ]);
  assert.deepEqual(fixture.context.chatMetadata.ste_phone, {
    diary: { version: 1, entries: [] },
    games: { version: 1, spaces: { "space-a": first, "space-b": second } },
  });
  assert.deepEqual(storage.read(fixture.id, "space-a"), first);
  fixture.switchChat("b");
  assert.equal(storage.read(fixture.chat.getSnapshot()!.id, "space-a"), null);
  await assert.rejects(storage.write(fixture.id, "space-b", second), /聊天已变化/);
});

test("读心术拒绝覆盖未知版本的存档", async () => {
  const fixture = storageFixture({ games: { version: 2, spaces: {} } });
  const storage = createStGameStorage(fixture.metadata);
  assert.throws(() => storage.read(fixture.id, "space-a"), /存储格式无效/);
  await assert.rejects(storage.write(fixture.id, "space-a", emptyGameData()), /存储格式无效/);
  assert.equal(fixture.submitted.length, 0);
});

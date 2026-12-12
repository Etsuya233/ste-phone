import assert from "node:assert/strict";
import { test } from "node:test";
const createEmptyMapData = () => ({ version: 1 as const, maps: {} });
import { createStMapStorage } from "./map-storage.ts";
import { storageFixture } from "./storage-fixture.ts";

test("地图保存发布到原会话，等待备份时切回同名聊天不会覆盖新数据", async () => {
  const f = storageFixture();
  const storage = createStMapStorage(f.metadata);
  const captured = f.context.chatMetadata;
  const backup = Promise.withResolvers<void>();
  f.actions.backup = () => backup.promise;
  const data = createEmptyMapData();
  const saving = storage.write(f.id, data);
  f.switchChat("b");
  f.switchChat("a", { ste_phone: { diary: { latest: true } } });
  backup.resolve();
  await saving;
  assert.deepEqual(captured.ste_phone, { maps: data });
  assert.equal(storage.read(f.id), null);
  assert.deepEqual(f.context.chatMetadata.ste_phone, { diary: { latest: true } });
});

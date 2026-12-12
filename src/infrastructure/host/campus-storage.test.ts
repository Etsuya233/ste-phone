import assert from "node:assert/strict";
import test from "node:test";
import { emptyCampus } from "../../apps/campus-community/campus-domain.ts";
import { createStCampusStorage } from "./campus-storage.ts";
import { storageFixture } from "./storage-fixture.ts";

test("Twitter 合并同一群聊不同空间，发布失败不修改现有元数据", async () => {
  const f = storageFixture({ diary: { entries: ["kept"] } }, "group-a");
  const storage = createStCampusStorage(f.metadata);
  const first = { ...emptyCampus(), appliedBatches: ["first"] };
  const second = { ...emptyCampus(), appliedBatches: ["second"] };
  await storage.write(f.id, "space-a", first);

  f.actions.beforePublish = () => {
    throw new Error("冲突");
  };
  await assert.rejects(storage.write(f.id, "space-b", second), /冲突/);
  assert.equal(storage.read(f.id, "space-b"), null);
  f.actions.beforePublish = () => {};
  await storage.write(f.id, "space-b", second);
  assert.deepEqual(storage.read(f.id, "space-a"), first);
  assert.deepEqual(storage.read(f.id, "space-b"), second);
  assert.deepEqual((f.context.chatMetadata.ste_phone as Record<string, unknown>).diary, {
    entries: ["kept"],
  });
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { createEmptyDiary } from "../../apps/diary/diary.ts";
import { createStDiaryStorage } from "./diary-storage.ts";
import { storageFixture } from "./storage-fixture.ts";

test("日记保存发布到单聊和群聊，拒绝发布后可重试", async () => {
  for (const group of [null, "group"]) {
    const f = storageFixture({}, group);
    const diary = createStDiaryStorage(f.metadata);
    f.actions.beforePublish = () => {
      throw new Error("冲突");
    };
    await assert.rejects(diary.write(f.id, createEmptyDiary()), /冲突/);
    assert.equal(diary.read(f.id), null);
    f.actions.beforePublish = () => {};
    await diary.write(f.id, createEmptyDiary());
    assert.deepEqual(diary.read(f.id), createEmptyDiary());
  }
});
test("legacy settings disable automatic images and invalid references fail explicitly", () => {
  const { metadata, context, id } = storageFixture();
  const storage = createStDiaryStorage(metadata);
  const data = createEmptyDiary();
  context.chatMetadata.ste_phone = {
    diary: {
      ...data,
      version: 1,
      settings: { timeoutSeconds: 300, maxTokens: 10240 },
      entries: [{ image: { id: "hub", imagePath: "/old.png" } }],
    },
  };
  const migrated = storage.read(id)!;
  assert.equal(migrated.settings.autoGenerateImage, false);
  assert.equal(migrated.version, 2);
  assert.deepEqual(migrated.entries[0]!.image, { source: "hub", id: "hub", imagePath: "/old.png" });
  context.chatMetadata.ste_phone = { diary: { ...data, entries: [{ image: { id: "bad" } }] } };
  assert.throws(() => storage.read(id), /配图引用无效/);
});

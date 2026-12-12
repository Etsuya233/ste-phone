import assert from "node:assert/strict";
import { test } from "node:test";
import { createEmptyDiary } from "../../apps/diary/diary.ts";
import { createStCharacterOverrideStorage } from "./character-override-storage.ts";
import { createStDiaryStorage } from "./diary-storage.ts";
import { createStChatMetadataStorage } from "./chat-metadata-storage.ts";
import { storageFixture } from "./storage-fixture.ts";

const overrides = { version: 2 as const, spaces: { stable: { person: { name: "小夏" } } } };

test("同步发布 ste_phone，等待备份的并发保存合并最新数据块，保留其他插件", async () => {
  const f = storageFixture({}, "group");
  const characters = createStCharacterOverrideStorage(f.metadata);
  const diary = createStDiaryStorage(f.metadata);
  const backup = Promise.withResolvers<void>();
  f.actions.backup = () => backup.promise;
  const first = characters.write(f.id, overrides);
  const next = diary.write(f.id, createEmptyDiary());
  assert.deepEqual(f.submitted, [{ ste_phone: { characterOverrides: overrides } }]);
  assert.deepEqual(characters.read(f.id), overrides);
  f.context.chatMetadata.otherPlugin = "new";
  backup.resolve();
  await Promise.all([first, next]);
  assert.deepEqual(f.context.chatMetadata, {
    otherPlugin: "new",
    ste_phone: { characterOverrides: overrides, diary: createEmptyDiary() },
  });
});

test("来回切换后迟到备份和排队任务都不会改写重新打开的聊天", async () => {
  const f = storageFixture();
  const backup = Promise.withResolvers<void>();
  f.actions.backup = () => backup.promise;
  const diary = createStDiaryStorage(f.metadata);
  const first = diary.write(f.id, createEmptyDiary());
  const stale = assert.rejects(
    createStCharacterOverrideStorage(f.metadata).write(f.id, overrides),
    /聊天已变化/,
  );
  f.switchChat("b");
  f.switchChat("a", { ste_phone: { new: true } });
  backup.resolve();
  await Promise.all([first, stale]);
  assert.equal(f.submitted.length, 1);
  assert.deepEqual(f.context.chatMetadata.ste_phone, { new: true });
  f.context.characters[0]!.avatar = "other.png";
  await assert.rejects(diary.write(f.id, createEmptyDiary()), /聊天已变化/);
});

test("Storage 缺失或版本不符时仍可读取导出，拒绝写入和恢复", async () => {
  const f = storageFixture({ diary: createEmptyDiary() }, null, 2);
  for (const storage of [f.metadata, createStChatMetadataStorage(() => f.context, f.chat)]) {
    const diary = createStDiaryStorage(storage);
    assert.deepEqual(diary.read(f.id), createEmptyDiary());
    assert.deepEqual(storage.readSavedPhone(f.chat.getSnapshot()!), { diary: createEmptyDiary() });
    await assert.rejects(diary.write(f.id, createEmptyDiary()), /STE Storage/);
    await assert.rejects(storage.replaceSavedPhone(f.chat.getSnapshot()!, {}), /STE Storage/);
  }
  assert.equal(f.submitted.length, 0);
});

test("队列失败不会阻塞重试，发布前重新检查编辑归属", async () => {
  const f = storageFixture();
  const characters = createStCharacterOverrideStorage(f.metadata);
  f.actions.beforePublish = () => {
    throw new Error("拒绝发布");
  };
  const first = assert.rejects(
    createStDiaryStorage(f.metadata).write(f.id, createEmptyDiary()),
    /拒绝发布/,
  );
  let current = true;
  const next = assert.rejects(
    characters.write(f.id, overrides, () => {
      if (!current) {
        throw new Error("资料实例已变化");
      }
    }),
    /资料实例已变化/,
  );
  current = false;
  await Promise.all([first, next]);
  f.actions.beforePublish = () => {};
  await characters.write(f.id, overrides);
  assert.equal(f.submitted.length, 1);
});

test("手动导入先保全再替换，等待文件核验后才能刷新", async () => {
  const f = storageFixture({ unknownApp: 1 });
  const verified = Promise.withResolvers<void>();
  const published = Promise.withResolvers<void>();
  let protectedOld = false;
  f.actions.protect = async () => {
    protectedOld = true;
  };
  f.actions.verify = () => {
    published.resolve();
    return verified.promise;
  };
  let finished = false;
  const result = f.metadata.replaceSavedPhone(f.chat.getSnapshot()!, { other: 2 }).then(() => {
    finished = true;
  });
  await published.promise;
  assert.equal(protectedOld, true);
  assert.equal(finished, false);
  assert.deepEqual(f.context.chatMetadata, { otherPlugin: "keep", ste_phone: { other: 2 } });
  const diary = createStDiaryStorage(f.metadata);
  await assert.rejects(diary.write(f.id, createEmptyDiary()), /正在恢复/);
  verified.resolve();
  await result;
  await assert.rejects(diary.write(f.id, createEmptyDiary()), /刷新/);
});

test("保全失败或保全期间切换聊天都不替换", async () => {
  const f = storageFixture();
  f.actions.protect = async () => {
    throw new Error("配额不足");
  };
  const target = f.chat.getSnapshot()!;
  await assert.rejects(f.metadata.replaceSavedPhone(target, {}), /配额不足/);
  f.actions.protect = async () => {
    f.switchChat("b");
    f.switchChat("a");
  };
  await assert.rejects(f.metadata.replaceSavedPhone(target, {}), /聊天已变化/);
  assert.equal(f.submitted.length, 0);
});

test("Storage 恢复使用 App 空闲与归属检查，不重复保全，失败可重试", async () => {
  const f = storageFixture();
  const data = {
    ste_phone: {
      wechat: {
        version: 1,
        account: null,
        conversations: [
          {
            id: "chat",
            people: ["a", "b"].map((id) => ({ id, name: id, scopeId: "scope" })),
            messages: ["1", "2"].map((id) => ({
              id,
              senderId: "a",
              content: { type: "text", text: "你好" },
              createdAt: "2026-11-11T00:00:00Z",
            })),
          },
        ],
      },
      diary: { ...createEmptyDiary(), version: 1 },
    },
  };
  assert.equal(f.adapter.id, "ste-phone");
  assert.deepEqual(f.adapter.keys, ["ste_phone"]);
  assert.equal(f.adapter.reloadAfterRestore, true);
  assert.match(f.adapter.summarize(data), /微信 2 条消息，日记 0 篇/);
  f.actions.protect = async () => assert.fail("不应重复保全");
  f.actions.assertIdle = () => {
    throw new Error("微信有任务正在运行");
  };
  await assert.rejects(
    f.adapter.restore(data, () => {}),
    /微信有任务/,
  );
  f.actions.assertIdle = () => {};
  let current = true;
  const stale = f.adapter.restore(data, () => {
    if (!current) {
      throw new Error("确认失效");
    }
  });
  current = false;
  await assert.rejects(stale, /确认失效/);
  assert.equal(f.submitted.length, 0);
  f.actions.verify = async () => {
    throw new Error("读回不匹配");
  };
  await assert.rejects(
    f.adapter.restore(data, () => {}),
    /尚未确认/,
  );
  assert.deepEqual(f.context.chatMetadata.ste_phone, data.ste_phone);
  await assert.rejects(createStDiaryStorage(f.metadata).write(f.id, createEmptyDiary()), /刷新/);
  f.actions.verify = async () => {};
  assert.equal(await f.adapter.restore(data, () => {}), "reload");
});

test("同名重载隔离排队写入，CHAT_CHANGED 前拒绝旧提交，普通浅拷贝仍可保存", async () => {
  const f = storageFixture();
  const firstTarget = f.chat.getSnapshot();
  const diary = createStDiaryStorage(f.metadata);
  f.context.chatMetadata = { ...f.context.chatMetadata, theme: true };
  const backup = Promise.withResolvers<void>();
  f.actions.backup = () => backup.promise;
  const first = diary.write(f.id, createEmptyDiary());
  const stale = assert.rejects(
    createStCharacterOverrideStorage(f.metadata).write(f.id, overrides),
    /聊天已变化/,
  );
  const next = { ste_phone: { unknown: 1 } };
  f.context.chatMetadata = next;
  assert.throws(() => diary.read(f.id), /聊天已变化/);
  f.switchChat("a", next);
  assert.notEqual(f.chat.getSnapshot(), firstTarget);
  assert.equal(f.chat.getSnapshot()!.id, f.id);
  backup.resolve();
  await Promise.all([first, stale]);
  assert.equal(f.submitted.length, 1);
  assert.deepEqual(f.context.chatMetadata.ste_phone, { unknown: 1 });
  f.context.chatMetadata = { ...next, integrity: "another" };
  await assert.rejects(diary.write(f.id, createEmptyDiary()), /聊天已变化/);
});

test("摘要逐块报告无法读取的内容，拒绝损坏备份，允许从好备份恢复", async () => {
  const f = storageFixture({ wechat: { conversations: [null] } });
  const malformed = { ste_phone: [] };
  assert.match(f.adapter.summarize(malformed), /格式无效/);
  await assert.rejects(
    f.adapter.restore(malformed, () => {}),
    /格式无效/,
  );
  const bad = {
    ste_phone: { wechat: { version: 6, conversations: [null] }, diary: createEmptyDiary() },
  };
  assert.match(f.adapter.summarize(bad), /微信 数据无法读取，日记 0 篇/);
  await assert.rejects(f.adapter.restore(bad, () => {}));
  const future = { ste_phone: { diary: { version: 99, entries: [] } } };
  assert.match(f.adapter.summarize(future), /日记 数据无法读取/);
  await assert.rejects(f.adapter.restore(future, () => {}));
  assert.equal(f.submitted.length, 0);
  const good = { ste_phone: { diary: createEmptyDiary() } };
  assert.equal(await f.adapter.restore(good, () => {}), "reload");
});

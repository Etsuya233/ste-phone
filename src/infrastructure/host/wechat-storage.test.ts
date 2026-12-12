import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyWechat } from "../../apps/wechat/wechat.ts";
import type { WechatData } from "../../apps/wechat/wechat.ts";
import { createStWechatStorage } from "./wechat-storage.ts";
import { storageFixture } from "./storage-fixture.ts";

function fixture(group: string | null) {
  const f = storageFixture({ diary: { version: 1, entries: ["kept"] } }, group);
  return { ...f, storage: createStWechatStorage(f.metadata) };
}
test("reply guidance round-trips through chat metadata for single and group chats", async () => {
  for (const groupId of [null, "group-a"]) {
    const f = fixture(groupId);
    const data = {
      ...emptyWechat(),
      replyGuidance: { "stable-scope": { person: "多用 Emoji 😊\n更傲娇一些" } },
    };
    await f.storage.write(f.id, data);
    assert.deepEqual((f.submitted[0]!.ste_phone as Record<string, unknown>).wechat, data);
    assert.deepEqual((f.submitted[0]!.ste_phone as Record<string, unknown>).diary, {
      version: 1,
      entries: ["kept"],
    });
    assert.deepEqual(f.storage.read(f.id), data);
  }
});

test("moments round-trip alongside existing metadata and invalid moments fail before sending", async () => {
  for (const groupId of [null, "group-a"]) {
    const f = fixture(groupId);
    const data: WechatData = {
      ...emptyWechat(),
      replyGuidance: { stable: { a: "公开表达指导" } },
      moments: {
        stable: [
          {
            id: "post",
            author: { id: "a", name: "甲", scopeId: "stable" },
            text: "分享",
            media: [
              { type: "video", description: "落日" },
              {
                type: "image",
                description: "晚霞",
                prompt: "天空",
                image: { source: "hub", id: "hub", imagePath: "/sky.png" },
              },
              { type: "video", description: "海浪" },
            ],
            createdAt: "2026-11-03T00:00:00.000Z",
            comments: [],
          },
        ],
      },
    };
    await f.storage.write(f.id, data);
    assert.deepEqual(f.storage.read(f.id), data);
    assert.deepEqual((f.context.chatMetadata.ste_phone as Record<string, unknown>).diary, {
      version: 1,
      entries: ["kept"],
    });
    const invalid = {
      ...data,
      moments: { stable: [{ ...data.moments!.stable![0]!, createdAt: "bad" }] },
    };
    await assert.rejects(f.storage.write(f.id, invalid), /保存时间无效/);
    assert.equal(f.submitted.length, 1);
    (f.context.chatMetadata.ste_phone as Record<string, unknown>).wechat = invalid;
    assert.throws(() => f.storage.read(f.id), /保存时间无效/);
  }
});

test("微信在发布前允许取消，发布后取消不撤销已提交的消息", async () => {
  const f = fixture(null);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(f.storage.write(f.id, emptyWechat(), controller.signal), {
    name: "AbortError",
  });
  assert.equal(f.submitted.length, 0);
  const next = new AbortController();
  const backup = Promise.withResolvers<void>();
  f.actions.backup = () => backup.promise;
  const saving = f.storage.write(f.id, emptyWechat(), next.signal);
  next.abort();
  backup.resolve();
  await saving;
  assert.equal(f.submitted.length, 1);
  assert.deepEqual(f.storage.read(f.id), emptyWechat());
});
test("legacy moments migrate on read and persist on explicit save for single and group chats", async () => {
  for (const groupId of [null, "group-a"]) {
    const f = fixture(groupId);
    const { storage, context } = f;
    const legacy = {
      ...emptyWechat(),
      version: 1,
      moments: {
        stable: [
          { type: "none" },
          { type: "images", descriptions: ["旧图片", "第二张"] },
          {
            type: "images",
            items: [
              {
                description: "新图片",
                prompt: "细节",
                image: { id: "hub", imagePath: "/image.png" },
              },
            ],
          },
          { type: "video", description: "旧视频" },
        ].map((media, index) => ({
          id: `old-${index}`,
          author: { id: "a", name: "甲", scopeId: "stable" },
          text: "旧动态",
          media,
          createdAt: "2026-11-04T00:00:00Z",
          comments: [],
        })),
      },
    };
    context.chatMetadata.ste_phone = { diary: { version: 1, entries: ["kept"] }, wechat: legacy };
    const original = structuredClone(context.chatMetadata);
    const loaded = storage.read(f.id)!;
    assert.deepEqual(
      loaded.moments!.stable!.map((moment) => moment.media),
      [
        [],
        [
          { type: "image", description: "旧图片" },
          { type: "image", description: "第二张" },
        ],
        [
          {
            type: "image",
            description: "新图片",
            prompt: "细节",
            image: { source: "hub", id: "hub", imagePath: "/image.png" },
          },
        ],
        [{ type: "video", description: "旧视频" }],
      ],
    );
    assert.deepEqual(context.chatMetadata, original);
    assert.equal(loaded.version, 6);
    await storage.write(f.id, loaded);
    assert.deepEqual(storage.read(f.id), loaded);
    assert.deepEqual((context.chatMetadata.ste_phone as Record<string, unknown>).diary, {
      version: 1,
      entries: ["kept"],
    });
  }
});

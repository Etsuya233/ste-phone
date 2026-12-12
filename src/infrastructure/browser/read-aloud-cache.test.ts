import assert from "node:assert/strict";
import test from "node:test";
import { IDBFactory } from "fake-indexeddb";
import { createIndexedDbReadAloudCache } from "./read-aloud-cache.ts";

const first = { contentId: "diary:chat-1:entry-1", text: "第一段", providerKey: "voice-1" };
const second = { ...first, text: "第二段" };
const anotherContent = { ...first, contentId: "diary:chat-2:entry-1" };
const anotherVoice = { ...first, providerKey: "voice-2" };

test("朗读缓存按内容身份、分段文本和实际合成配置匹配，重新打开后仍可读取", async () => {
  const factory = new IDBFactory();
  const cache = createIndexedDbReadAloudCache(factory);
  const generation = await cache.captureGeneration();
  const audio = new Blob(["mp3"], { type: "audio/mpeg" });
  await cache.write(first, audio, generation);

  const reopened = createIndexedDbReadAloudCache(factory);
  const cached = await reopened.read(first);
  assert.equal(await cached?.text(), "mp3");
  assert.equal(cached?.type, "audio/mpeg");
  for (const key of [second, anotherContent, anotherVoice]) {
    assert.equal(await reopened.read(key), undefined);
  }
});

test("缓存统计按内容与配置计算版本数，覆盖同一段时只统计最后一次保存的音频", async () => {
  const cache = createIndexedDbReadAloudCache(new IDBFactory());
  const generation = await cache.captureGeneration();
  await Promise.all(
    [first, second, anotherContent, anotherVoice].map((key) =>
      cache.write(key, new Blob(["音频"]), generation),
    ),
  );
  await cache.write(first, new Blob(["mp3"]), generation);

  assert.deepEqual(await cache.stats(), { versions: 3, segments: 4, bytes: 21 });
});

test("清空与另一连接的写入并发时清掉已排队的旧段，并拒绝迟到的旧代音频", async () => {
  const factory = new IDBFactory();
  const playerCache = createIndexedDbReadAloudCache(factory);
  const settingsCache = createIndexedDbReadAloudCache(factory);
  const oldGeneration = await playerCache.captureGeneration();
  await settingsCache.captureGeneration();
  const audio = new Blob(["mp3"]);

  await Promise.all([
    playerCache.write(first, audio, oldGeneration),
    settingsCache.clear(),
    playerCache.write(second, audio, oldGeneration),
  ]);
  await playerCache.write(anotherContent, audio, oldGeneration);

  assert.deepEqual(await settingsCache.stats(), { versions: 0, segments: 0, bytes: 0 });
  for (const key of [first, second, anotherContent]) {
    assert.equal(await playerCache.read(key), undefined);
  }

  const reopened = createIndexedDbReadAloudCache(factory);
  const newGeneration = await reopened.captureGeneration();
  assert.notEqual(newGeneration, oldGeneration);
  await reopened.write(first, audio, newGeneration);
  assert.deepEqual(await settingsCache.stats(), { versions: 1, segments: 1, bytes: 3 });
});

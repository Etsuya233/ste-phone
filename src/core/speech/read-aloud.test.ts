import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { defaultSpeechConnection, type SpeechConnection } from "./public.ts";
import type { ReadAloudCacheKey } from "./read-aloud-cache.ts";
import { readAloudSegmentRanges, readAloudSegments } from "./read-aloud-segments.ts";
import { ReadAloudController } from "./read-aloud.ts";

class TestAudio {
  src = "";
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeupdate: (() => void) | null = null;
  onloadedmetadata: (() => void) | null = null;
  currentTime = 0;
  duration = 0;
  playbackRate = 1;
  volume = 1;
  playCount = 0;
  pauseCount = 0;
  playError?: DOMException;

  async play() {
    this.playCount++;
    if (this.playError) {
      throw this.playError;
    }
  }

  pause() {
    this.pauseCount++;
  }

  removeAttribute(name: string) {
    assert.equal(name, "src");
    this.src = "";
  }

  load() {}
}

function setup() {
  const audio = new TestAudio();
  const requests: {
    text: string;
    connection: SpeechConnection;
    signal: AbortSignal;
    resolve: (blob: Blob, cacheKey?: string | null) => void;
    reject: (error: Error) => void;
  }[] = [];
  const connections = { current: defaultSpeechConnection, providerKey: "marin" as string | null };
  const entries = new Map<string, Blob>();
  const writes: { key: ReadAloudCacheKey; generation: number }[] = [];
  const controller = new ReadAloudController(
    {
      async getCacheKey() {
        return connections.providerKey;
      },
      generateWithCacheKey(connection, text, signal) {
        const key = connections.providerKey;
        const { promise, resolve, reject } = Promise.withResolvers<{
          audio: Blob;
          cacheKey: string | null;
        }>();
        requests.push({
          text,
          connection,
          signal,
          resolve: (audio, cacheKey = key) => resolve({ audio, cacheKey }),
          reject,
        });
        return promise;
      },
    },
    () => connections.current,
    {
      async captureGeneration() {
        return 1;
      },
      async read(key) {
        return entries.get(JSON.stringify(key));
      },
      async write(key, audio, generation) {
        writes.push({ key, generation });
        entries.set(JSON.stringify(key), audio);
      },
    },
    () => audio as unknown as HTMLAudioElement,
  );
  return { controller, requests, audio, connections, writes };
}

const clip = new Blob(["audio"], { type: "audio/mp3" });

test("按自然段和句子分段，超长单句在字符边界切分", () => {
  const sentence = "你好".repeat(100) + "。";
  const longSentence = "😀".repeat(320);
  assert.deepEqual(
    readAloudSegments(`\n  第一段。\r\n\r\n${sentence}下一句。\n${longSentence}\n`),
    ["第一段。", sentence + "下一句。", "😀".repeat(300), "😀".repeat(20)],
  );
  assert.deepEqual(readAloudSegments(sentence.repeat(2)), [sentence, sentence]);
  assert.deepEqual(readAloudSegments(" \n "), []);
});

test("分段区间按原文顺序定位，重复句子不会串位", () => {
  const text = "好。\r\n\r\n好。\n最后一段";
  assert.deepEqual(readAloudSegmentRanges(text), [
    { text: "好。", start: 0, end: 2 },
    { text: "好。", start: 6, end: 8 },
    { text: "最后一段", start: 9, end: 13 },
  ]);
  assert.deepEqual(readAloudSegmentRanges(" \n "), []);
});

test("播放期间只预取下一段，并从暂停位置继续", async () => {
  const { controller, requests, audio, connections } = setup();
  controller.start("日记", "一\n二\n三", "diary:1");
  await setImmediate();
  assert.deepEqual(
    requests.map(({ text }) => text),
    ["一"],
  );
  connections.current = { ...defaultSpeechConnection, voice: "cedar" };
  connections.providerKey = "cedar";
  requests[0]!.resolve(clip);
  await setImmediate();
  assert.deepEqual(
    requests.map(({ text }) => text),
    ["一", "二"],
  );
  assert.deepEqual(requests[1]!.connection, connections.current);
  assert.deepEqual(controller.getSnapshot(), {
    status: "playing",
    owner: "日记",
    segment: 1,
    total: 3,
    segmentText: "一",
    elapsed: 0,
    duration: 0,
  });

  controller.pause();
  assert.equal(audio.pauseCount, 1);
  assert.equal(controller.getSnapshot().status, "paused");
  const firstUrl = audio.src;
  controller.resume();
  await setImmediate();
  assert.equal(audio.src, firstUrl);
  assert.equal(audio.playCount, 2);
  requests[1]!.resolve(clip);
  await setImmediate();
  assert.equal(requests.length, 2);
  connections.current = { ...connections.current, playbackRate: 1.5, volume: 0.5 };
  const endFirstClip = audio.onended!;
  endFirstClip();
  await setImmediate();
  assert.equal(
    await fetch(firstUrl).then(
      () => true,
      () => false,
    ),
    false,
  );
  assert.deepEqual(
    requests.map(({ text }) => text),
    ["一", "二", "三"],
  );
  endFirstClip();
  assert.equal(audio.playbackRate, 1.5);
  assert.equal(audio.volume, 0.5);
  assert.deepEqual(controller.getSnapshot(), {
    status: "playing",
    owner: "日记",
    segment: 2,
    total: 3,
    segmentText: "二",
    elapsed: 0,
    duration: 0,
  });

  requests[2]!.resolve(clip);
  audio.onended?.();
  await setImmediate();
  audio.onended?.();
  assert.equal(audio.src, "");
  assert.deepEqual(controller.getSnapshot(), { status: "idle" });
});

test("播放进度随音频时间更新，暂停和停止后不产生迟到状态", async () => {
  const { controller, requests, audio } = setup();
  controller.start("进度", "一\n二", "diary:progress");
  await setImmediate();
  requests[0]!.resolve(clip);
  await setImmediate();
  audio.duration = 22.5;
  audio.currentTime = 10;
  audio.ontimeupdate?.();
  assert.deepEqual(controller.getSnapshot(), {
    status: "playing",
    owner: "进度",
    segment: 1,
    total: 2,
    segmentText: "一",
    elapsed: 10,
    duration: 22.5,
  });
  const lateTimeUpdate = audio.ontimeupdate!;
  controller.pause();
  assert.deepEqual(controller.getSnapshot(), {
    status: "paused",
    owner: "进度",
    segment: 1,
    total: 2,
    segmentText: "一",
    elapsed: 10,
    duration: 22.5,
  });
  controller.stop("进度");
  lateTimeUpdate();
  audio.currentTime = 12;
  audio.ontimeupdate?.();
  assert.deepEqual(controller.getSnapshot(), { status: "idle" });
});

test("预取失败等当前段播完再展示，重试从失败段继续", async () => {
  const { controller, requests, audio } = setup();
  controller.start("帖子", "一\n二", "post:1");
  await setImmediate();
  requests[0]!.resolve(clip);
  await setImmediate();
  requests[1]!.reject(new Error("连接失败"));
  await setImmediate();
  assert.equal(controller.getSnapshot().status, "playing");
  audio.onended?.();
  await setImmediate();
  assert.deepEqual(controller.getSnapshot(), {
    status: "error",
    owner: "帖子",
    segment: 2,
    total: 2,
    segmentText: "二",
    elapsed: 0,
    duration: 0,
    message: "连接失败",
  });
  controller.retry();
  await setImmediate();
  assert.equal(requests[2]!.text, "二");
  assert.equal(requests[2]!.signal.aborted, false);
});

test("自动播放被拦截后，主动重试直接播放已合成音频", async () => {
  const { controller, requests, audio } = setup();
  audio.playError = new DOMException("play blocked", "NotAllowedError");
  controller.start("消息", "一", "wechat:1");
  await setImmediate();
  requests[0]!.resolve(clip);
  await setImmediate();
  assert.equal(controller.getSnapshot().status, "error");
  const firstUrl = audio.src;
  audio.playError = undefined;
  controller.retry();
  assert.equal(audio.playCount, 2);
  assert.equal(audio.src, firstUrl);
  await setImmediate();
  assert.equal(requests.length, 1);
  assert.equal(controller.getSnapshot().status, "playing");
  controller.stop("消息");
});

test("缓存音频解码失败后，重试重新合成并覆盖该段缓存", async () => {
  const { controller, requests, audio, writes } = setup();
  const contentId = "wechat:1";
  controller.start("首次播放", "一", contentId);
  await setImmediate();
  requests[0]!.resolve(clip);
  await setImmediate();
  controller.stop();

  controller.start("再次播放", "一", contentId);
  await setImmediate();
  assert.equal(requests.length, 1);
  audio.onerror?.();
  assert.equal(controller.getSnapshot().status, "error");

  controller.retry();
  await setImmediate();
  assert.equal(requests.length, 2);
  const replacement = new Blob(["replacement"], { type: "audio/mp3" });
  requests[1]!.resolve(replacement);
  await setImmediate();
  assert.equal(controller.getSnapshot().status, "playing");
  assert.equal(writes.length, 2);
  assert.deepEqual(writes[1], writes[0]);

  controller.start("第三次播放", "一", contentId);
  await setImmediate();
  assert.equal(requests.length, 2);
  assert.equal(await (await fetch(audio.src)).text(), "replacement");
  controller.stop();
});

test("新朗读中止旧任务，旧页面停止与迟到响应都不影响新任务", async () => {
  const { controller, requests, audio, writes } = setup();
  controller.start("旧消息", "一", "wechat:old");
  await setImmediate();
  controller.pause();
  controller.start("新消息", "二", "wechat:new");
  await setImmediate();
  assert.equal(requests[0]!.signal.aborted, true);
  controller.stop("旧消息");
  requests[0]!.resolve(clip);
  await setImmediate();
  assert.equal(audio.playCount, 0);
  assert.deepEqual(controller.getSnapshot(), {
    status: "loading",
    owner: "新消息",
    segment: 1,
    total: 1,
    segmentText: "二",
    elapsed: 0,
    duration: 0,
  });

  controller.stop("新消息");
  assert.equal(requests[1]!.signal.aborted, true);
  requests[1]!.resolve(clip);
  await setImmediate();
  assert.equal(audio.playCount, 0);
  assert.deepEqual(controller.getSnapshot(), { status: "idle" });
  assert.deepEqual(writes, []);
});

test("换音色后照常播放已预取的音频，下次取音频使用新音色", async () => {
  const { controller, requests, audio, connections, writes } = setup();
  controller.start("消息", "一\n二\n三", "wechat:1");
  await setImmediate();
  requests[0]!.resolve(clip);
  await setImmediate();
  assert.equal(requests[1]!.text, "二");

  connections.current = { ...defaultSpeechConnection, voice: "cedar" };
  connections.providerKey = "cedar";
  requests[1]!.resolve(clip);
  audio.onended?.();
  await setImmediate();
  assert.equal(audio.playCount, 2);
  assert.deepEqual(writes[1]?.key, { contentId: "wechat:1", text: "二", providerKey: "marin" });
  assert.equal(requests.length, 3);
  assert.equal(requests[2]!.text, "三");
  assert.equal(requests[2]!.connection, connections.current);
  requests[2]!.resolve(clip);
  await setImmediate();
  assert.deepEqual(writes[2], {
    key: { contentId: "wechat:1", text: "三", providerKey: "cedar" },
    generation: 1,
  });
  controller.stop();
});

test("相同正文来源可以跨页面复用，缓存键使用实际合成配置", async () => {
  const { controller, requests, audio, connections, writes } = setup();
  controller.start("首个页面", "一", "diary:1");
  await setImmediate();
  requests[0]!.resolve(clip, "cedar");
  await setImmediate();
  assert.deepEqual(writes[0]?.key, { contentId: "diary:1", text: "一", providerKey: "cedar" });

  connections.providerKey = "cedar";
  controller.start("重开的页面", "一", "diary:1");
  await setImmediate();
  assert.equal(requests.length, 1);
  assert.equal(audio.playCount, 2);

  controller.start("重开的页面", "已改正文", "diary:1");
  await setImmediate();
  assert.equal(requests.length, 2);

  controller.start("另一个页面", "一", "diary:2");
  await setImmediate();
  assert.equal(requests.length, 3);
  controller.stop();
});

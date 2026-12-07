import { type SpeechConnection, type SpeechTransport } from "./public.ts";
import type { ReadAloudCache, ReadAloudCacheKey } from "./read-aloud-cache.ts";
import { readAloudSegments } from "./read-aloud-segments.ts";

interface ReadAloudProgress {
  owner: string;
  segment: number;
  total: number;
  /** 当前段的原文，播放器用来说明正在读哪一句。 */
  segmentText: string;
  /** 当前段已播放的秒数与总秒数，元数据未就绪时为 0。 */
  elapsed: number;
  duration: number;
}

export type ReadAloudSnapshot =
  | { status: "idle" }
  | ({ status: "loading" | "playing" | "paused" } & ReadAloudProgress)
  | ({ status: "error"; message: string } & ReadAloudProgress);

type SynthesisResult = { audio: Blob } | { error: unknown };

interface ReadAloudTask {
  owner: string;
  segments: string[];
  index: number;
  skipCacheForSegment?: true;
  contentId: string;
  cacheGeneration: Promise<number | undefined>;
  audio: HTMLAudioElement;
  url?: string;
  attempt: AbortController;
  playRequest?: symbol;
  nextAudio?: { connection: SpeechConnection; result: Promise<SynthesisResult> };
}

export class ReadAloudController {
  private task?: ReadAloudTask;
  private snapshot: ReadAloudSnapshot = { status: "idle" };
  private readonly listeners = new Set<() => void>();
  private readonly transport: Pick<SpeechTransport, "getCacheKey" | "generateWithCacheKey">;
  private readonly getConnection: () => SpeechConnection | undefined;
  private readonly cache: Pick<ReadAloudCache, "captureGeneration" | "read" | "write">;
  private readonly createAudio: () => HTMLAudioElement;

  constructor(
    transport: Pick<SpeechTransport, "getCacheKey" | "generateWithCacheKey">,
    getConnection: () => SpeechConnection | undefined,
    cache: Pick<ReadAloudCache, "captureGeneration" | "read" | "write">,
    createAudio = () => new Audio(),
  ) {
    this.transport = transport;
    this.getConnection = getConnection;
    this.cache = cache;
    this.createAudio = createAudio;
  }

  getSnapshot = () => this.snapshot;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  start(owner: string, text: string, contentId: string) {
    const segments = readAloudSegments(text);
    if (!segments.length) {
      return;
    }
    this.releaseTask();
    const task: ReadAloudTask = {
      owner,
      contentId,
      // 清空前开始的任务沿用旧代号，即使后续段落在清空后才开始合成。
      cacheGeneration: this.cache.captureGeneration().catch((error) => {
        console.warn("无法读取朗读缓存代号", error);
        return undefined;
      }),
      segments,
      index: 0,
      audio: this.createAudio(),
      attempt: new AbortController(),
    };
    this.task = task;
    void this.loadSegment(task);
  }

  pause() {
    const task = this.task;
    if (!task || (this.snapshot.status !== "playing" && this.snapshot.status !== "loading")) {
      return;
    }
    task.playRequest = undefined;
    task.audio.pause();
    this.publish({ status: "paused", ...this.progress(task) });
  }

  resume() {
    const task = this.task;
    if (task && this.snapshot.status === "paused") {
      this.publish({ status: "loading", ...this.progress(task) });
      if (task.url) {
        void this.playSegment(task);
      }
    }
  }

  retry() {
    const task = this.task;
    if (task && this.snapshot.status === "error") {
      if (task.url) {
        // 浏览器拦截自动播放时保留音频，在主动点击的同一调用栈内重试。
        this.publish({ status: "loading", ...this.progress(task) });
        void this.playSegment(task);
        return;
      }
      task.attempt = new AbortController();
      void this.loadSegment(task);
    }
  }

  stop(owner?: string) {
    if (!this.task || (owner !== undefined && this.task.owner !== owner)) {
      return;
    }
    this.releaseTask();
    this.publish({ status: "idle" });
  }

  private async loadSegment(task: ReadAloudTask, paused = false) {
    const { signal } = task.attempt;
    this.publish({ status: paused ? "paused" : "loading", ...this.progress(task) });
    if (signal.aborted) {
      return;
    }
    try {
      const prefetched = task.nextAudio;
      const connection = this.getConnection() ?? prefetched?.connection;
      if (!connection) {
        throw new Error("请先在「设置 → 语音连接」保存连接");
      }
      const pending =
        prefetched?.result ??
        this.synthesize(task, connection, task.index, task.skipCacheForSegment);
      task.nextAudio = undefined;
      const result = await pending;
      if (signal.aborted) {
        return;
      }
      if ("error" in result) {
        throw result.error;
      }
      const url = URL.createObjectURL(result.audio);
      task.url = url;
      task.audio.onended = () => {
        if (task.url === url) {
          this.advance(task);
        }
      };
      task.audio.onerror = () => {
        if (task.url === url) {
          // 解码失败的 Blob 可能已写入缓存，显式重试需要重新合成这一段。
          task.skipCacheForSegment = true;
          this.fail(task, new Error("音频播放失败"));
        }
      };
      task.audio.ontimeupdate = () => this.publishTime(task, url);
      task.audio.onloadedmetadata = () => this.publishTime(task, url);
      task.audio.src = url;
      task.audio.defaultPlaybackRate = connection.playbackRate;
      task.audio.playbackRate = connection.playbackRate;
      task.audio.volume = connection.volume;
      task.audio.preservesPitch = connection.preservePitch;
    } catch (error) {
      if (!signal.aborted) {
        this.fail(task, error);
      }
      return;
    }
    if (this.snapshot.status !== "paused") {
      void this.playSegment(task);
    }
  }

  private async playSegment(task: ReadAloudTask) {
    const playRequest = Symbol();
    task.playRequest = playRequest;
    try {
      await task.audio.play();
    } catch (error) {
      // 主动暂停、换段或停止时，浏览器可能迟到拒绝旧的 play()。
      if (task.playRequest !== playRequest) {
        return;
      }
      if (error instanceof DOMException && error.name === "NotAllowedError") {
        this.publish({ status: "error", ...this.progress(task), message: "点击重试以播放音频" });
      } else {
        if (error instanceof DOMException && error.name === "NotSupportedError") {
          task.skipCacheForSegment = true;
        }
        this.fail(task, error);
      }
      return;
    }
    if (task.playRequest !== playRequest) {
      return;
    }
    if (task.index + 1 < task.segments.length && !task.nextAudio) {
      const connection = this.getConnection();
      // 已发起的预取照常播放，下一次取音频时再读取新的合成配置。
      if (connection) {
        task.nextAudio = {
          connection,
          result: this.synthesize(task, connection, task.index + 1),
        };
      }
    }
    this.publish({ status: "playing", ...this.progress(task) });
  }

  private async synthesize(
    task: ReadAloudTask,
    connection: SpeechConnection,
    index: number,
    skipCache = false,
  ): Promise<SynthesisResult> {
    const { signal } = task.attempt;
    try {
      const text = task.segments[index]!;
      const [providerKey, generation] = await Promise.all([
        skipCache ? null : this.transport.getCacheKey(connection),
        task.cacheGeneration,
      ]);
      signal.throwIfAborted();
      if (providerKey !== null && generation !== undefined) {
        const key: ReadAloudCacheKey = { contentId: task.contentId, text, providerKey };
        const cached = await this.cache.read(key).catch((error) => {
          console.warn("无法读取朗读缓存", error);
          return undefined;
        });
        if (cached) {
          return { audio: cached };
        }
      }
      signal.throwIfAborted();
      const { audio, cacheKey } = await this.transport.generateWithCacheKey(
        connection,
        text,
        signal,
      );
      if (cacheKey !== null && generation !== undefined && !signal.aborted) {
        // STE Voice 可能在查缓存之后切换配置，以实际生成请求的参数为准。
        const key = { contentId: task.contentId, text, providerKey: cacheKey };
        void this.cache.write(key, audio, generation).catch((error) => {
          console.warn("无法保存朗读缓存", error);
        });
      }
      return { audio };
    } catch (error) {
      // 预取失败留给该段开始时展示，当前段可以正常播完。
      return { error };
    }
  }

  private advance(task: ReadAloudTask) {
    this.releaseAudio(task);
    task.index++;
    task.skipCacheForSegment = undefined;
    if (task.index === task.segments.length) {
      this.stop();
    } else {
      void this.loadSegment(task, this.snapshot.status === "paused");
    }
  }

  private publishTime(task: ReadAloudTask, url: string) {
    if (this.task !== task || task.url !== url) {
      return;
    }
    const { status } = this.snapshot;
    if (status !== "playing" && status !== "paused") {
      return;
    }
    this.publish({ status, ...this.progress(task) });
  }

  private fail(task: ReadAloudTask, error: unknown) {
    task.attempt.abort();
    task.nextAudio = undefined;
    const progress = this.progress(task);
    this.releaseAudio(task);
    this.publish({
      status: "error",
      ...progress,
      message: error instanceof Error ? error.message : String(error),
    });
  }

  private releaseTask() {
    const task = this.task;
    if (task) {
      this.task = undefined;
      task.attempt.abort();
      this.releaseAudio(task);
    }
  }

  private releaseAudio(task: ReadAloudTask) {
    task.playRequest = undefined;
    const { audio, url } = task;
    if (url) {
      audio.onended = null;
      audio.onerror = null;
      audio.ontimeupdate = null;
      audio.onloadedmetadata = null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(url);
      task.url = undefined;
    }
  }

  private progress(task: ReadAloudTask): ReadAloudProgress {
    const { audio } = task;
    return {
      owner: task.owner,
      segment: task.index + 1,
      total: task.segments.length,
      segmentText: task.segments[task.index] ?? "",
      elapsed: Number.isFinite(audio.currentTime) ? Math.max(0, audio.currentTime) : 0,
      duration: Number.isFinite(audio.duration) ? Math.max(0, audio.duration) : 0,
    };
  }

  private publish(snapshot: ReadAloudSnapshot) {
    this.snapshot = snapshot;
    this.listeners.forEach((listener) => listener());
  }
}

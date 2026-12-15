import type { DataAppPublic, DataScope } from "./public.ts";

export interface ChronicleReference {
  readonly id: string;
  readonly characterIds: readonly string[];
  readonly endTime: string;
  readonly updatedAt: string;
}

export interface StoryIndex {
  readonly hostChatId: string;
  readonly sourceId: string;
  readonly stableScopeId: string;
  readonly scope: DataScope;
  readonly revision: number;
  readonly worldTime: string;
  /** 只含剧情时刻前已结束且时间有效的纪要，不复制正文。 */
  readonly chronicles: readonly ChronicleReference[];
}

export type DataChanges =
  | { kind: "error"; error: Error }
  | { kind: "initial"; current: StoryIndex }
  | {
      kind: "changed";
      current: StoryIndex;
      previousWorldTime: string;
      added: readonly ChronicleReference[];
      updated: readonly ChronicleReference[];
      removedIds: readonly string[];
    };

export interface DataChangeSource {
  subscribeChanges(listener: (change: DataChanges) => void): () => void;
}

/** 启用自动写作和后续变更使用同一套时间与身份规则。 */
export async function readStoryIndex(data: DataAppPublic): Promise<StoryIndex> {
  const { context, hostChatId, revision } = data.getSnapshot();
  if (!context.available || !hostChatId || !context.chatIdentity || !context.scopeId) {
    throw new Error("当前聊天的资料尚未就绪");
  }
  const scope = { chatIdentity: context.chatIdentity, scopeId: context.scopeId };
  const version = data.captureVersion(scope);
  const { sourceId, stableScopeId } = await data.identity(scope);
  const states = await data.readWorldState(scope);
  const worldTime = states[0]?.worldTime;
  if (
    states.length !== 1 ||
    !worldTime ||
    !Number.isFinite(Date.parse(worldTime.replace(" ", "T")))
  ) {
    throw new Error("需要一条包含有效剧情时间的世界状态");
  }
  const chronicles = await data.readChronicleIndex({ ...scope, endedBy: worldTime });
  data.assertVersion(scope, version);
  return { hostChatId, scope, sourceId, stableScopeId, revision, worldTime, chronicles };
}

function compare(previous: StoryIndex | undefined, current: StoryIndex): DataChanges {
  if (
    !previous ||
    previous.sourceId !== current.sourceId ||
    previous.stableScopeId !== current.stableScopeId
  ) {
    return { kind: "initial", current };
  }
  const before = new Map(previous.chronicles.map((item) => [item.id, item]));
  const added: ChronicleReference[] = [];
  const updated: ChronicleReference[] = [];
  for (const item of current.chronicles) {
    const old = before.get(item.id);
    if (!old) {
      added.push(item);
    } else if (
      old.updatedAt !== item.updatedAt ||
      old.endTime !== item.endTime ||
      JSON.stringify(old.characterIds) !== JSON.stringify(item.characterIds)
    ) {
      updated.push(item);
    }
    before.delete(item.id);
  }
  return {
    kind: "changed",
    current,
    previousWorldTime: previous.worldTime,
    added,
    updated,
    removedIds: [...before.keys()],
  };
}

/** 所有订阅者共享一份索引。绑定切换立即丢弃基线，连续提交只读最后一版。 */
export class DataChangeMonitor {
  readonly #data: DataAppPublic;
  readonly #listeners = new Set<(change: DataChanges) => void>();
  #timer?: ReturnType<typeof setTimeout>;
  #previous?: StoryIndex;
  #generation = 0;
  readonly #matchesChat: (identity: string | null) => boolean;
  constructor(data: DataAppPublic, matchesChat: (identity: string | null) => boolean) {
    this.#matchesChat = matchesChat;
    this.#data = data;
  }

  subscribe(listener: (change: DataChanges) => void) {
    this.#listeners.add(listener);
    if (this.#listeners.size === 1) {
      this.invalidate(true);
    } else if (this.#previous) {
      listener({ kind: "initial", current: this.#previous });
    }
    return () => {
      this.#listeners.delete(listener);
      if (!this.#listeners.size) {
        this.reset();
      }
    };
  }

  reset() {
    this.#generation++;
    clearTimeout(this.#timer);
    this.#previous = undefined;
  }

  invalidate(bindingChanged: boolean) {
    if (!this.#listeners.size) {
      return;
    }
    if (bindingChanged) {
      this.reset();
    }
    clearTimeout(this.#timer);
    const generation = ++this.#generation;
    this.#timer = setTimeout(() => void this.#refresh(generation), 300);
  }

  async #refresh(generation: number) {
    const { context, hostChatId } = this.#data.getSnapshot();
    if (!hostChatId || !context.available || !this.#matchesChat(context.chatIdentity)) {
      return;
    }
    let change: DataChanges;
    try {
      const current = await readStoryIndex(this.#data);
      if (generation !== this.#generation) {
        return;
      }
      change = compare(this.#previous, current);
      this.#previous = current;
    } catch (error) {
      if (generation !== this.#generation) {
        return;
      }
      change = { kind: "error", error: error as Error };
    }
    for (const listener of this.#listeners) {
      listener(change);
    }
  }
}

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
  const { sourceId, stableScopeId } = await data.describe(scope);
  const world = await data.query({
    ...scope,
    sql: "SELECT world_time,datetime(world_time) FROM phone_world_state LIMIT 2",
  });
  const worldTime = world.rows[0]?.[0];
  if (world.rows.length !== 1 || typeof worldTime !== "string" || !world.rows[0]?.[1]) {
    throw new Error("需要一条包含有效剧情时间的世界状态");
  }
  const chronicles: ChronicleReference[] = [];
  // 一页按纪要计数，多人关联不会在分页边界被切断。
  for (;;) {
    const page = await data.query({
      ...scope,
      sql: `SELECT c.stable_record_id,c.end_time,s._phone_updated_at,
        json_group_array(DISTINCT l.stable_character_id) FILTER (WHERE l.stable_character_id IS NOT NULL) AS people
        FROM phone_chronicles c
        JOIN src_chronicle s ON s._phone_record_id=c.record_id
        LEFT JOIN phone_chronicle_characters l ON l.chronicle_id=c.record_id
        WHERE datetime(c.start_time)<=datetime(c.end_time) AND datetime(c.end_time)<=datetime(:now)
        GROUP BY c.stable_record_id ORDER BY c.stable_record_id LIMIT 200 OFFSET :offset`,
      params: { now: worldTime, offset: chronicles.length },
    });
    if (data.getSnapshot().revision !== revision || data.getSnapshot().hostChatId !== hostChatId) {
      throw new Error("读取纪要期间资料已变化，请重试");
    }
    if (page.truncated) {
      throw new Error("纪要索引读取被截断");
    }
    for (const [id, endTime, updatedAt, people] of page.rows) {
      if (typeof id !== "string" || typeof endTime !== "string" || typeof people !== "string") {
        throw new Error("纪要身份、时间或人物关联无效");
      }
      chronicles.push({
        id,
        endTime,
        updatedAt: String(updatedAt),
        characterIds: JSON.parse(people).sort(),
      });
    }
    if (page.rows.length < 200) {
      break;
    }
  }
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

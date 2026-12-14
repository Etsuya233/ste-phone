import {
  readStoryIndex,
  type DataAppPublic,
  type StoryIndex,
  type DataChangeSource,
} from "../data-source/public.ts";
import { diaryAuthorKey, sameDiaryAuthor, type DiaryBookAuthor } from "./diary-books.ts";
import type { DiaryData } from "./diary.ts";
import { readDiaryMoment } from "./diary-time.ts";

export interface DiaryProgress {
  readonly author: DiaryBookAuthor;
  /** 启用前已有的纪要和已写入的纪要。待写集合由当前关联减去这些 ID 得出。 */
  readonly recordedIds: readonly string[];
  readonly lastDay?: string;
}

export interface AutomaticPage {
  readonly author: DiaryBookAuthor;
  readonly chronicleIds: readonly string[];
  readonly revision: number;
  readonly worldTime: string;
  readonly backfill: boolean;
  readonly previous?: string;
}

export async function configureAuthors(
  data: DataAppPublic,
  existing: readonly DiaryProgress[],
  selected: readonly DiaryBookAuthor[],
): Promise<readonly DiaryProgress[]> {
  const added = selected.filter(
    (author) => !existing.some((item) => sameDiaryAuthor(item.author, author)),
  );
  const retained = existing.filter((item) =>
    selected.some((author) => sameDiaryAuthor(item.author, author)),
  );
  if (!added.length) {
    return retained;
  }
  const index = await readStoryIndex(data);
  const people = await data.readCharacters(
    index.scope,
    added.map((author) => author.id),
  );
  if (index.revision !== data.getSnapshot().revision) {
    throw new Error("资料已变化，请重新保存");
  }
  return [
    ...retained,
    ...added.map(({ id, scopeId, sourceId, name }) => {
      if (
        scopeId !== index.stableScopeId ||
        sourceId !== index.sourceId ||
        !people.some((person) => person.id === id)
      ) {
        throw new Error("自动日记作者已不在当前资料中");
      }
      return {
        author: { id, scopeId, sourceId, name },
        recordedIds: index.chronicles
          .filter((item) => item.characterIds.includes(id))
          .map((item) => item.id),
      };
    }),
  ];
}

// 当天已经写过后才发生的事留给下一晚。日期只按剧情日历运算。
function followingDay(day: string) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

export function nextAutomaticPage(data: DiaryData, index: StoryIndex): AutomaticPage | undefined {
  const today = index.worldTime.slice(0, 10);
  const moment = readDiaryMoment(index.worldTime);
  if (!moment) {
    throw new Error("无法识别自动日记的剧情日期");
  }
  for (const { author, recordedIds, lastDay } of data.automation ?? []) {
    if (author.scopeId !== index.stableScopeId || author.sourceId !== index.sourceId) {
      continue;
    }
    const recorded = new Set(recordedIds);
    const pending = index.chronicles.filter(
      (c) => c.characterIds.includes(author.id) && !recorded.has(c.id),
    );
    if (!pending.length) {
      continue;
    }
    const first = pending.map((item) => item.endTime.slice(0, 10)).sort()[0]!;
    const day = lastDay && first <= lastDay ? followingDay(lastDay) : first;
    if (day > today || (day === today && (!moment.clock || moment.clock < "22:00"))) {
      continue;
    }
    const backfill = day < today;
    const worldTime = backfill ? day + " 23:59:59" : index.worldTime;
    const previous = data.entries.find(
      (entry) =>
        sameDiaryAuthor(entry.author, author) &&
        entry.worldTime.replace("T", " ") <= worldTime.replace("T", " "),
    )?.body;
    return {
      author,
      revision: index.revision,
      worldTime,
      backfill,
      previous,
      chronicleIds: pending
        .filter((item) => item.endTime.slice(0, 10) <= day)
        .map((item) => item.id),
    };
  }
}

export function recordAutomaticPage(data: DiaryData, page: AutomaticPage): DiaryData {
  return {
    ...data,
    automation: data.automation!.map((item) =>
      sameDiaryAuthor(item.author, page.author)
        ? {
            ...item,
            lastDay: page.worldTime.slice(0, 10),
            recordedIds: [...item.recordedIds, ...page.chronicleIds],
          }
        : item,
    ),
  };
}

export function validateAutomation(value: readonly DiaryProgress[]) {
  if (!Array.isArray(value)) {
    throw new Error("自动日记设置无效");
  }
  const keys = new Set<string>();
  for (const item of value) {
    const author = item?.author;
    if (
      !author ||
      ![author.id, author.scopeId, author.sourceId, author.name].every(
        (field) => typeof field === "string" && field,
      ) ||
      keys.has(diaryAuthorKey(author)) ||
      !Array.isArray(item.recordedIds) ||
      !item.recordedIds.every((id: unknown) => typeof id === "string" && id) ||
      (item.lastDay !== undefined &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(item.lastDay) || !readDiaryMoment(item.lastDay)))
    ) {
      throw new Error("自动日记作者或写作进度无效");
    }
    keys.add(diaryAuthorKey(author));
  }
}

/** 只保留最新索引。任务结束再按已保存进度选下一篇，避免排队时固化过时的素材。 */
export class DiaryAutomation {
  #unsubscribe?: () => void;
  #index?: StoryIndex;
  readonly #data: DataAppPublic & DataChangeSource;
  readonly #wake: () => void;
  readonly #onError: (error: Error) => void;

  constructor(
    data: DataAppPublic & DataChangeSource,
    wake: () => void,
    onError: (error: Error) => void,
  ) {
    this.#data = data;
    this.#wake = wake;
    this.#onError = onError;
  }

  start() {
    if (this.#unsubscribe) {
      return;
    }
    this.#unsubscribe = this.#data.subscribeChanges((change) => {
      if (change.kind === "error") {
        this.#index = undefined;
        this.#onError(change.error);
        return;
      }
      this.#index = change.current;
      this.#wake();
    });
  }

  skipCurrent() {
    this.#index = undefined;
  }

  stop() {
    this.#unsubscribe?.();
    this.#unsubscribe = undefined;
    this.#index = undefined;
  }

  next(chatId: string, diary: DiaryData) {
    const index = this.#index;
    const { revision, context } = this.#data.getSnapshot();
    if (
      !index ||
      index.hostChatId !== chatId ||
      revision !== index.revision ||
      !context.available ||
      context.chatIdentity !== index.scope.chatIdentity ||
      context.scopeId !== index.scope.scopeId
    ) {
      return;
    }
    return nextAutomaticPage(diary, index);
  }
}

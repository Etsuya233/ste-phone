import type {
  DataAppPublic,
  DataScope,
  RecentChatSnapshot,
  SqlValue,
} from "../data-source/public.ts";
import type { DiaryBookAuthor } from "./diary-books.ts";
import type { AutomaticPage } from "./diary-automation.ts";
import type { DiaryAuthor } from "./diary.ts";

export interface DiaryWorld {
  readonly worldTime: string;
  readonly location: SqlValue;
  readonly weather: SqlValue;
  readonly clothing: SqlValue;
  readonly otherScenes: SqlValue;
}

export interface DiaryChronicle {
  readonly title: SqlValue;
  readonly content: SqlValue;
  readonly startTime: SqlValue;
  readonly endTime: SqlValue;
}

/** 一次生成已经取得的材料；普通资料更新不会重读或替换它们。 */
export interface DiaryContext {
  readonly author: DiaryAuthor;
  readonly world: DiaryWorld;
  readonly chronicles: readonly DiaryChronicle[];
  readonly chat?: RecentChatSnapshot;
  readonly previous?: string;
}

export function currentDiaryScope(data: DataAppPublic): DataScope {
  const { context } = data.getSnapshot();
  if (!context.available || !context.chatIdentity || !context.scopeId) {
    throw new Error(context.message ?? "当前 Memory 资料不可用");
  }
  return { chatIdentity: context.chatIdentity, scopeId: context.scopeId };
}

export async function readDiaryAuthors(
  data: DataAppPublic,
  scope: DataScope,
): Promise<DiaryAuthor[]> {
  const schema = await data.describe(scope);
  const authors = await data.readCharacters(scope);
  return authors
    .map(({ id, name, profileText, avatar }) => ({
      id,
      name,
      profileText,
      avatar,
      sourceId: schema.sourceId,
      scopeId: schema.stableScopeId,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "zh-Hans-CN") || a.id.localeCompare(b.id));
}

export async function readDiaryWorld(data: DataAppPublic, scope: DataScope): Promise<DiaryWorld> {
  const state = await data.query({
    ...scope,
    sql: "SELECT world_time,datetime(world_time),current_location,weather,clothing,other_scenes FROM phone_world_state LIMIT 2",
  });
  if (state.truncated || state.rows.length !== 1) {
    throw new Error("世界状态必须恰好有一条记录，才能确定日记时刻");
  }
  const [worldTime, validTime, location, weather, clothing, otherScenes] = state.rows[0]!;
  if (typeof worldTime !== "string" || typeof validTime !== "string") {
    throw new Error("世界状态缺少有效的剧情时间");
  }
  return {
    worldTime,
    location: location!,
    weather: weather!,
    clothing: clothing!,
    otherScenes: otherScenes!,
  };
}

async function readDiaryChronicles(
  data: DataAppPublic,
  scope: DataScope,
  currentRecordId: string,
  worldTime: string,
  ids?: readonly string[],
): Promise<readonly DiaryChronicle[]> {
  // 手动写作取最近五条，自动写作只读这次分配的纪要。两者都按剧情顺序返回。
  const chronicles = await data.query({
    ...scope,
    sql: `SELECT c.title,c.content,c.start_time,c.end_time FROM phone_chronicles c
      WHERE EXISTS (SELECT 1 FROM phone_chronicle_characters l WHERE l.chronicle_id=c.record_id AND l.character_id=:author)
      AND datetime(c.start_time) IS NOT NULL AND datetime(c.end_time) IS NOT NULL
      AND datetime(c.start_time)<=datetime(c.end_time) AND datetime(c.end_time)<=datetime(:now)
      ${ids ? "AND c.stable_record_id IN (SELECT value FROM json_each(:ids))" : ""}
      ORDER BY datetime(c.end_time) DESC,c.record_id DESC ${ids ? "" : "LIMIT 5"}`,
    params: {
      author: currentRecordId,
      now: worldTime,
      ...(ids ? { ids: JSON.stringify(ids) } : {}),
    },
  });
  if (chronicles.truncated) {
    throw new Error("最近纪要查询被截断");
  }
  if (ids && chronicles.rows.length !== ids.length) {
    throw new Error("待写纪要已变化，请重新取材");
  }
  return [...chronicles.rows].reverse().map(([title, content, startTime, endTime]) => ({
    title: title!,
    content: content!,
    startTime: startTime!,
    endTime: endTime!,
  }));
}

export async function readDiaryContext(
  data: DataAppPublic,
  selected: DiaryBookAuthor,
  signal: AbortSignal,
  page?: AutomaticPage,
): Promise<DiaryContext> {
  const scope = currentDiaryScope(data);
  const schema = await data.describe(scope);
  if (selected.sourceId !== schema.sourceId || selected.scopeId !== schema.stableScopeId) {
    throw new Error("原日记作者已不在当前资料中，请重新选择");
  }
  // 持久作者通过稳定身份找到当前实例；后续关系查询使用此次取得的实例 ID。
  const people = await data.readCharacters(scope, [selected.id]);
  const person = people[0];
  if (people.length !== 1 || !person?.recordId) {
    throw new Error("原日记作者已不在当前资料中，请重新选择");
  }
  const { recordId: currentRecordId, name, profileText } = person;
  const author = {
    id: selected.id,
    name,
    profileText:
      page?.backfill && person.fields
        ? person.fields
            .filter((field) => field.key !== "current_status" && field.value)
            .map((field) => field.label + "：" + field.value)
            .join("\n")
        : profileText,
    sourceId: schema.sourceId,
    scopeId: schema.stableScopeId,
  };
  // 补写时没有历史世界状态和按剧情日期过滤的聊天，避免引入后续剧情。
  const world = page?.backfill
    ? {
        worldTime: page.worldTime,
        location: null,
        weather: null,
        clothing: null,
        otherScenes: null,
      }
    : await readDiaryWorld(data, scope);
  signal.throwIfAborted();
  const chronicles = await readDiaryChronicles(
    data,
    scope,
    currentRecordId,
    world.worldTime,
    page?.chronicleIds,
  );
  const chat = page?.backfill ? undefined : await data.readRecentChat({ ...scope, count: 20 });
  signal.throwIfAborted();
  // 同一实例空间也可能应用新预设；整份材料必须仍属于作者的稳定空间。
  const current = await data.describe(scope);
  if (current.sourceId !== schema.sourceId || current.stableScopeId !== schema.stableScopeId) {
    throw new Error("取材期间稳定资料空间已变化，请重新选择日记作者");
  }
  if (page && page.revision !== data.getSnapshot().revision) {
    throw new Error("自动日记取材期间资料已变化");
  }
  return {
    previous: page?.previous,
    author,
    world,
    chronicles,
    chat,
  };
}

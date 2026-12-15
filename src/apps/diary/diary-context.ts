import type {
  DataAppPublic,
  DataScope,
  RecentChatSnapshot,
  ActiveInformationGaps,
  WorldState,
  StoryEntry,
} from "../data-source/public.ts";
import { readDiaryMoment } from "./diary-time.ts";
import type { DiaryBookAuthor } from "./diary-books.ts";
import type { AutomaticPage } from "./diary-automation.ts";
import type { DiaryAuthor } from "./diary.ts";

type DiaryWorld = Pick<WorldState, "location" | "weather" | "clothing" | "otherScenes"> & {
  worldTime: string;
};
type DiaryChronicle = Omit<StoryEntry, "id">;

/** 一次生成已经取得的材料；普通资料更新不会重读或替换它们。 */
export interface DiaryContext {
  readonly author: DiaryAuthor;
  readonly world: DiaryWorld;
  readonly chronicles: readonly DiaryChronicle[];
  readonly gaps?: ActiveInformationGaps;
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
  const version = data.captureVersion(scope);
  const [schema, authors] = await Promise.all([data.identity(scope), data.readCharacters(scope)]);
  data.assertVersion(scope, version);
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
  const states = await data.readWorldState(scope);
  if (states.length !== 1) {
    throw new Error("世界状态必须恰好有一条记录，才能确定日记时刻");
  }
  const { worldTime, location, weather, clothing, otherScenes } = states[0]!;
  if (
    !worldTime ||
    !readDiaryMoment(worldTime) ||
    !Number.isFinite(Date.parse(worldTime.replace(" ", "T")))
  ) {
    throw new Error("世界状态缺少有效的剧情时间");
  }
  return { worldTime, location, weather, clothing, otherScenes };
}

async function readDiaryChronicles(
  data: DataAppPublic,
  scope: DataScope,
  authorId: string,
  worldTime: string,
  ids?: readonly string[],
): Promise<readonly DiaryChronicle[]> {
  // 手动写作取最近五条，自动写作只读这次分配的纪要。两者都按剧情顺序返回。
  const entries = await data.readChronicles({
    ...scope,
    characterIds: [authorId],
    endedBy: worldTime,
    order: "endTimeDesc",
    ...(ids ? { ids } : { limit: 5 }),
  });
  if (ids && entries.length !== ids.length) {
    throw new Error("待写纪要已变化，请重新取材");
  }
  return [...entries]
    .reverse()
    .map(({ title, content, startTime, endTime }) => ({ title, content, startTime, endTime }));
}

async function readDiaryAuthor(
  data: DataAppPublic,
  scope: DataScope,
  selected: DiaryBookAuthor,
  backfill: boolean,
): Promise<DiaryAuthor> {
  const schema = await data.identity(scope);
  if (selected.sourceId !== schema.sourceId || selected.scopeId !== schema.stableScopeId) {
    throw new Error("原日记作者已不在当前资料中，请重新选择");
  }
  const [person] = await data.readCharacters(scope, [selected.id]);
  if (!person) {
    throw new Error("原日记作者资料不完整，请重新选择");
  }
  let profileText = person.profileText;
  if (backfill) {
    if (!person.fields) {
      throw new Error("补写日记时需要可排除近况的结构化人物资料");
    }
    profileText = person.fields
      .filter((field) => field.key !== "current_status" && field.value)
      .map((field) => field.label + "：" + field.value)
      .join("\n");
  }
  return {
    id: selected.id,
    name: person.name,
    profileText,
    sourceId: schema.sourceId,
    scopeId: schema.stableScopeId,
  };
}

export async function readDiaryContext(
  data: DataAppPublic,
  selected: DiaryBookAuthor,
  signal: AbortSignal,
  page?: AutomaticPage,
): Promise<DiaryContext> {
  const scope = currentDiaryScope(data);
  const version = data.captureVersion(scope);
  const author = await readDiaryAuthor(data, scope, selected, page?.backfill === true);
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
    selected.id,
    world.worldTime,
    page?.chronicleIds,
  );
  // 当前认知可能含后续揭密，不能作为补写日期的知情状态。
  const [chat, gaps] = page?.backfill
    ? []
    : await Promise.all([
        data.readRecentChat({ ...scope, count: 20 }),
        data.readActiveInformationGaps(scope),
      ]);
  signal.throwIfAborted();
  // 同一实例空间也可能应用新预设；整份材料必须仍属于作者的稳定空间。
  const current = await data.identity(scope);
  if (current.sourceId !== author.sourceId || current.stableScopeId !== author.scopeId) {
    throw new Error("取材期间稳定资料空间已变化，请重新选择日记作者");
  }
  if (page && page.revision !== data.getSnapshot().revision) {
    throw new Error("自动日记取材期间资料已变化");
  }
  data.assertVersion(scope, version);
  return { previous: page?.previous, author, world, chronicles, chat, gaps };
}

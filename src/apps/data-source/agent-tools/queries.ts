import type { Static } from "typebox";
import type {
  BrowseRecord,
  DataAppPublic,
  DataScope,
  ActiveInformationGaps,
  StoryContext,
} from "../public.ts";
import type { schemas } from "./parameters.ts";

export interface StoryToolOptions {
  data: DataAppPublic;
  scope: DataScope;
  participantIds: readonly string[];
  actorId: string;
  signal: AbortSignal;
}

function brief(text: string, limit = 180) {
  return text.length <= limit ? text : text.slice(0, limit) + "…";
}

function relatedPeople(records: readonly BrowseRecord[]) {
  return records.flatMap((record) => {
    const links = record.fields.flatMap((field) =>
      field.links.filter((link) => link.table === "characters").map((link) => link.id),
    );
    if (record.table === "characters") {
      links.push(record.id);
    }
    return links;
  });
}

/** 前情按已有覆盖边界裁分，先给最近几条；继续向前翻时不重复发送提要。 */
function recentStory(story: StoryContext, offset: number, limit: number) {
  const entries = [
    ...story.summaries.map((row) => ({ table: "plot_summaries", ...row })),
    ...story.chronicles.map((row) => ({ table: "chronicle", ...row })),
  ];
  const end = Math.max(0, entries.length - offset);
  return {
    recap: offset === 0 ? story.recap : undefined,
    recapAvailable: story.recapAvailable,
    entries: entries.slice(Math.max(0, end - limit), end),
    nextOffset: end > limit ? offset + limit : null,
  };
}

/** 资料仅作为背景。单独附带扮演者及相关人物的有效信息差，不向检索工具开放信息差原表。 */
export class StoryQueries {
  readonly #options: StoryToolOptions;
  #gaps?: Promise<ActiveInformationGaps>;
  constructor(options: StoryToolOptions) {
    this.#options = options;
  }

  async #knowledge(characterIds: readonly string[]) {
    const { data, scope, actorId } = this.#options;
    this.#options.signal.throwIfAborted();
    // 只在同一次 Agent 运行、同一版本中共享查询，失败后允许模型重试。
    this.#gaps ??= data.readActiveInformationGaps(scope).catch((error) => {
      this.#gaps = undefined;
      throw error;
    });
    const gaps = await this.#gaps;
    if (!gaps.available) {
      return gaps;
    }
    const involved = new Set([actorId, ...characterIds]);
    const records = gaps.records.filter((gap) => gap.characterIds.some((id) => involved.has(id)));
    return { available: true, actorId, records };
  }

  async participants({ characterIds, include }: Static<typeof schemas.participants>) {
    const { data, scope, participantIds } = this.#options;
    const ids = characterIds ?? participantIds;
    if (ids.some((id) => !participantIds.includes(id))) {
      throw new Error("仅能读取当前参与人物，其他人物请通过 browse_records 查询");
    }
    const [people, bonds, informationGaps] = await Promise.all([
      !include || include.includes("profiles") ? data.readCharacters(scope, ids) : undefined,
      !include || include.includes("relationships")
        ? data.readRelationships({ ...scope, characterIds: ids })
        : undefined,
      this.#knowledge(ids),
    ]);
    if (people && people.length !== ids.length) {
      throw new Error("参与人物已不在当前资料中");
    }
    return {
      profiles: people?.map(({ id, name, profileText }) => ({ id, name, profileText })),
      relationships: bonds?.filter(
        (r) => ids.includes(r.characterAId) && ids.includes(r.characterBId),
      ),
      informationGaps,
    };
  }

  async story({
    include = ["world_state"],
    recentChatCount = 10,
    offset = 0,
    limit = 3,
  }: Static<typeof schemas.story>) {
    const { data, scope, participantIds } = this.#options;
    const [worldState, plotRecap, storyContext, recent, informationGaps] = await Promise.all([
      include.includes("world_state") ? data.readWorldState(scope) : undefined,
      include.includes("plot_recap") && !include.includes("story_context")
        ? this.#recap()
        : undefined,
      include.includes("story_context") ? data.readStoryContext(scope) : undefined,
      include.includes("recent_chat")
        ? data.readRecentChat({ ...scope, count: recentChatCount })
        : undefined,
      this.#knowledge(participantIds),
    ]);
    return {
      worldState,
      plotRecap,
      storyContext: storyContext && recentStory(storyContext, offset, limit),
      recentChat: recent?.messages,
      informationGaps,
    };
  }

  async #recap() {
    const { data, scope } = this.#options;
    const schema = await data.directory(scope);
    if (!schema.objects.some((t) => t.name === "plot_recap")) {
      return {
        available: false,
        reason: "此空间没有前情提要表，请查询 story_context 获取近期剧情。",
      };
    }
    return { available: true, recap: await data.readPlotRecap(scope) };
  }

  async tables() {
    const { data, scope } = this.#options;
    const tables = await data.catalog(scope);
    return { tables: tables.filter((t) => t.key !== "information_gap" && t.count !== null) };
  }

  async browse(
    { table, query, offset = 0, limit = 10, characterIds }: Static<typeof schemas.browse>,
    signal: AbortSignal,
  ) {
    // 由资料服务在一次搜索中扫描底层分页，避免每个结果页从头重查。
    const page = await this.#options.data.browse({
      ...this.#options.scope,
      signal,
      table,
      query,
      characterId: characterIds,
      offset,
      limit,
    });
    signal.throwIfAborted();
    return {
      table,
      records: page.records.map(({ id, title, text }) => ({
        id,
        title: brief(title),
        summary: brief(text),
      })),
      nextOffset: page.nextOffset,
      informationGaps: await this.#knowledge(relatedPeople(page.records)),
    };
  }

  async records({ table, ids }: Static<typeof schemas.records>, signal: AbortSignal) {
    const page = await this.#options.data.browse({
      ...this.#options.scope,
      signal,
      table,
      id: ids,
      limit: ids.length,
    });
    signal.throwIfAborted();
    // raw 是来源原值，可能含已覆写字段及实例 ID。只返回生效后的显示值与稳定引用。
    return {
      table,
      records: page.records.map(({ id, title, fields }) => ({
        id,
        title,
        fields: fields.map(({ key, label, value, links }) => ({
          key,
          label,
          value,
          links: links.length ? links : undefined,
        })),
      })),
      missingIds: ids.filter((id) => !page.records.some((record) => record.id === id)),
      informationGaps: await this.#knowledge(relatedPeople(page.records)),
    };
  }

  async related({ characterIds, offset = 0, limit = 5 }: Static<typeof schemas.related>) {
    const { data, scope, participantIds } = this.#options;
    const ids = characterIds ?? participantIds;
    const {
      relationships,
      heldItems,
      importantEvents,
      otherCharacters,
      locations = [],
    } = await data.readRelatedBackground({ ...scope, participantIds: ids });
    const next = offset + limit;
    const people = otherCharacters.slice(offset, next);
    const bonds = relationships.slice(offset, next);
    const events = importantEvents.slice(offset, next);
    const involved = [
      ...ids,
      ...people.map((p) => p.id),
      ...bonds.flatMap((r) => [r.characterA.id, r.characterB.id]),
      ...events.flatMap((e) => e.characters.map((p) => p.id)),
    ];
    return {
      relationships: bonds,
      heldItems: heldItems.slice(offset, next),
      importantEvents: events,
      locations: locations.slice(offset, next),
      otherCharacters: people.map(({ id, name, role }) => ({ id, name, role })),
      nextOffset: [relationships, heldItems, importantEvents, locations, otherCharacters].some(
        (rows) => rows.length > next,
      )
        ? next
        : null,
      informationGaps: await this.#knowledge(involved),
    };
  }
}

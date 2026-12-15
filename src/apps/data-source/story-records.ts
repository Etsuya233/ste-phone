import type { Row, SourceReader, TableFilter } from "./ports/source-reader.ts";
import { strings } from "./character-profiles.ts";
import { checkTimeline, requireTable, storyTables } from "./story-schema.ts";
import type {
  ChronicleFilter,
  ParticipantFilter,
  RecordFilter,
  ActiveInformationGaps,
  PlotRecap,
} from "./story-model.ts";
import { displaySource, type Overrides } from "./display-source.ts";
import type { SqlValue } from "./database.ts";

function ids(raw: SqlValue | undefined, many: boolean) {
  if (raw == null) {
    return [];
  }
  return many ? strings(raw) : [String(raw)];
}
function required(value: SqlValue | undefined) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("资料身份或必填文本无效");
  }
  return value;
}
function text(value: SqlValue | undefined) {
  return value == null ? null : String(value);
}
function entry(row: Row) {
  return {
    id: required(row.$stable_id),
    title: required(row.summary),
    content: required(row.details),
    startTime: text(row.start_time),
    endTime: text(row.end_time),
  };
}

/** 引用列保存实例身份。按目标表合并一次读取，返回稳定身份，避免把旧分支的引用带入新聊天。 */
async function references(reader: SourceReader, key: string, rows: Row[], keys: string[]) {
  const columns = reader.table(key).columns.filter((c) => c.reference && keys.includes(c.name));
  const targets = new Map<string, Map<string, string>>();
  for (const target of new Set(columns.map((c) => c.reference!.table))) {
    const refs = columns.filter((c) => c.reference!.table === target);
    const instances = new Set(
      rows.flatMap((row) => refs.flatMap((c) => ids(row[c.name], c.reference!.multiple))),
    );
    if (!instances.size) {
      continue;
    }
    const linked = await reader.rows(target, { instanceIds: [...instances], columns: [] });
    targets.set(
      target,
      new Map(linked.map((row) => [required(row.$record_id), required(row.$stable_id)])),
    );
  }
  return (row: Row, key: string) => {
    const ref = columns.find((c) => c.name === key)?.reference;
    if (!ref) {
      return [];
    }
    const map = targets.get(ref.table);
    return [...new Set(ids(row[key], ref.multiple))].map((id) => {
      const stable = map?.get(id);
      if (!stable) {
        throw new Error(
          `${row.$stable_id} 引用了不存在的${ref.table === "characters" ? "人物" : ref.table}`,
        );
      }
      return stable;
    });
  };
}

export class StoryRecords {
  readonly source: SourceReader;
  readonly overrides: () => Overrides;
  constructor(source: SourceReader, overrides: () => Overrides) {
    this.source = source;
    this.overrides = overrides;
  }
  private async rows(key: string, filter: TableFilter = {}) {
    requireTable(this.source.schema, key);
    const definition = storyTables.get(key)!;
    const included = { ...definition.fields, ...definition.optional };
    const columns = this.source
      .table(key)
      .columns.filter((c) => Object.hasOwn(included, c.name))
      .map((c) => c.name);
    // 仅接受各业务接口实际声明的查询条件，过滤掉范围、状态快照等无关属性。
    const { ids, limit, offset, endedBy, startedFrom, order, characterIds, status } = filter;
    return this.source.rows(key, {
      ids,
      limit,
      offset,
      endedBy,
      startedFrom,
      order,
      characterIds,
      status,
      columns,
    });
  }
  async people(ids?: readonly string[]) {
    requireTable(this.source.schema, "characters");
    const rows = await this.source.rows("characters", { ids });
    const records = await displaySource(
      this.source,
      this.source.table("characters"),
      rows,
      this.overrides(),
    );
    return Object.freeze(records.map((record) => record.person!));
  }
  story() {
    checkTimeline(this.source.schema);
    return this.source.story();
  }
  async recaps(): Promise<PlotRecap | null> {
    const rows = await this.rows("plot_recap");
    const refs = await references(this.source, "plot_recap", rows, ["covered_summary"]);
    const nonempty = rows.filter((r) => text(r.details)?.trim());
    if (nonempty.length > 1) {
      throw new Error("存在多条非空前情提要");
    }
    const row = nonempty[0];
    return row
      ? {
          id: required(row.$stable_id),
          content: required(row.details),
          coveredSummaryId: refs(row, "covered_summary")[0] ?? null,
        }
      : null;
  }
  async summaries(filter: RecordFilter) {
    return (await this.rows("plot_summaries", filter)).map(entry);
  }
  async chronicles(filter: ChronicleFilter) {
    const rows = await this.rows("chronicle", filter);
    const refs = await references(this.source, "chronicle", rows, [
      "related_characters",
      "related_locations",
      "plot_summary",
    ]);
    return rows.map((r) => ({
      ...entry(r),
      keyDialogue: text(r.key_dialogue),
      characterIds: refs(r, "related_characters"),
      locationIds: refs(r, "related_locations"),
      summaryId: refs(r, "plot_summary")[0] ?? null,
    }));
  }
  async gaps(filter: ParticipantFilter & { status?: string }) {
    const rows = await this.rows("information_gap", filter);
    const refs = await references(this.source, "information_gap", rows, ["related_characters"]);
    return rows.map((r) => ({
      id: required(r.$stable_id),
      name: required(r.name),
      fact: text(r.fact),
      knowledge: text(r.knowledge),
      characterIds: refs(r, "related_characters"),
      status: text(r.status),
    }));
  }
  async activeGaps(): Promise<ActiveInformationGaps> {
    if (!this.source.schema.objects.some((o) => o.name === "information_gap")) {
      return { available: false, reason: "当前空间未提供信息差表，不能据此推断人物知情" };
    }
    return { available: true, records: await this.gaps({ status: "有效" }) };
  }
  async relationships(filter: ParticipantFilter) {
    const rows = await this.rows("relationships", filter);
    const refs = await references(this.source, "relationships", rows, [
      "character_a",
      "character_b",
    ]);
    return rows.map((r) => ({
      id: required(r.$stable_id),
      description: text(r.summary),
      keyFacts: text(r.key_facts),
      characterAId: required(refs(r, "character_a")[0]),
      characterBId: required(refs(r, "character_b")[0]),
    }));
  }
  async locations(filter: RecordFilter) {
    return (await this.rows("locations", filter)).map((r) => ({
      id: required(r.$stable_id),
      name: required(r.name),
      position: text(r.position),
      details: text(r.details),
    }));
  }
  async items(filter: RecordFilter & { holderIds?: readonly string[] }) {
    const rows = await this.rows("items", { ...filter, characterIds: filter.holderIds });
    const refs = await references(this.source, "items", rows, ["owner", "current_location"]);
    return rows.map((r) => ({
      id: required(r.$stable_id),
      name: required(r.name),
      description: text(r.key_attributes),
      status: text(r.status),
      holderId: refs(r, "owner")[0] ?? null,
      locationId: refs(r, "current_location")[0] ?? null,
    }));
  }
  async events(filter: ParticipantFilter) {
    const rows = await this.rows("important_events", filter);
    const refs = await references(this.source, "important_events", rows, [
      "related_characters",
      "related_locations",
    ]);
    return rows.map((r) => ({
      id: required(r.$stable_id),
      name: required(r.name),
      details: text(r.details),
      startTime: text(r.start_time),
      endTime: text(r.end_time),
      characterIds: refs(r, "related_characters"),
      locationIds: refs(r, "related_locations"),
      outcome: text(r.outcome),
    }));
  }
  async world() {
    const rows = await this.rows("story_state");
    return rows.map((r) => ({
      id: required(r.$stable_id),
      name: text(r.name),
      worldTime: text(r.current_time),
      location: text(r.current_location),
      weather: text(r.weather),
      clothing: text(r.clothing),
      otherScenes: text(r.other_scenes),
    }));
  }
  index(endedBy: string) {
    requireTable(this.source.schema, "chronicle", {
      start_time: "datetime",
      end_time: "datetime",
      related_characters: ["multi_reference", "characters"],
    });
    return this.source.index(endedBy);
  }
}

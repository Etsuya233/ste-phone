import { storyTables, schemaIssue, requireTable } from "./story-schema.ts";
import type { BrowseRequest, BrowseTable, BrowsePage, BrowseRecord } from "./story-model.ts";
import type { SourceReader } from "./ports/source-reader.ts";
import { displaySource, type Overrides } from "./display-source.ts";

export async function catalog(source: SourceReader) {
  const tables: BrowseTable[] = [];
  const keys = new Set([...storyTables.keys(), ...source.schema.objects.map((o) => o.name)]);
  for (const key of keys) {
    const table = source.schema.objects.find((o) => o.name === key);
    const label = table?.table?.name ?? storyTables.get(key)?.label ?? key;
    const error = schemaIssue(source.schema, key);
    try {
      tables.push({ key, label, count: table ? await source.count(key) : null, error });
    } catch (cause) {
      tables.push({ key, label, count: null, error: (cause as Error).message });
    }
  }
  return tables;
}

export async function browse(
  source: SourceReader,
  overrides: Overrides,
  request: BrowseRequest,
): Promise<BrowsePage> {
  const { table, query, id, characterId, offset = 0, limit = 40 } = request;
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 200 ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  ) {
    throw new Error("资料分页参数错误");
  }
  const needle = query?.trim().toLocaleLowerCase();
  const filter = {
    ids: typeof id === "string" ? [id] : id,
    characterIds: typeof characterId === "string" ? [characterId] : characterId,
  };
  if (table && characterId) {
    requireTable(source.schema, table);
  }
  if (table && !needle) {
    const rows = await source.rows(table, { ...filter, offset, limit: limit + 1 });
    const records = await displaySource(
      source,
      source.table(table),
      rows.slice(0, limit),
      overrides,
    );
    return { records, nextOffset: rows.length > limit ? offset + limit : null };
  }
  // 搜索的是手机实际显示的内容，包含覆写、引用和字段标签。逐页扫描，取得下一条匹配即停止。
  const records: BrowseRecord[] = [];
  let skipped = 0;
  for (const object of table ? [source.table(table)] : source.schema.objects) {
    for (let start = 0; ; start += 200) {
      request.signal?.throwIfAborted();
      const rows = await source.rows(object.name, { ...filter, offset: start, limit: 200 });
      for (const record of await displaySource(source, object, rows, overrides)) {
        if (
          needle &&
          ![record.title, record.text, ...record.fields.map((f) => f.key)].some((v) =>
            v.toLocaleLowerCase().includes(needle),
          )
        ) {
          continue;
        }
        if (skipped++ < offset) {
          continue;
        }
        if (records.length === limit) {
          return { records, nextOffset: offset + limit };
        }
        records.push(record);
      }
      if (rows.length < 200) {
        break;
      }
    }
  }
  return { records, nextOffset: null };
}

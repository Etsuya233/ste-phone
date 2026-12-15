import {
  quoteIdentifier as q,
  type DatabaseSchema,
  type SqlValue,
} from "../../apps/data-source/database.ts";
import type {
  ExecuteQuery,
  SourceReader,
  Row,
  TableFilter,
} from "../../apps/data-source/ports/source-reader.ts";
import { readTimeline, readIndex } from "./memory-timeline.ts";

export type FetchRows = (
  sql: string,
  params?: Record<string, SqlValue>,
  offset?: number,
  limit?: number,
) => Promise<Row[]>;

function pageQuery(query: ExecuteQuery): FetchRows {
  return async (sql, params = {}, offset = 0, limit = Number.MAX_SAFE_INTEGER) => {
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 0) {
      throw new Error("资料分页参数无效");
    }
    const rows: Row[] = [];
    while (rows.length < limit) {
      const size = Math.min(200, limit - rows.length);
      const page = await query(sql + " LIMIT :size OFFSET :offset", {
        ...params,
        size,
        offset: offset + rows.length,
      });
      if (page.truncated) {
        throw new Error("资料分页被截断");
      }
      for (const values of page.rows) {
        rows.push(Object.fromEntries(page.columns.map((name, i) => [name, values[i]!])));
      }
      if (page.rows.length < size) {
        break;
      }
    }
    return rows;
  };
}

// 只用固定的预设关联，输入一律是稳定身份。跨表 SQL 仍按当前实例身份关联。
function participantFilter(key: string) {
  const people =
    '(SELECT "$record_id" FROM characters WHERE "$stable_id" IN (SELECT value FROM json_each(:people)))';
  switch (key) {
    case "relationships":
      return `(character_a IN ${people} OR character_b IN ${people})`;
    case "items":
      return `owner IN ${people}`;
    case "chronicle":
    case "important_events":
    case "information_gap":
      return `EXISTS (SELECT 1 FROM json_each(related_characters) WHERE value IN ${people})`;
    default:
      throw new Error("此类资料没有人物关联");
  }
}

function selectRecords(read: FetchRows, key: string, filter: TableFilter) {
  const clauses: string[] = [];
  const params: Record<string, SqlValue> = {};
  if (filter.ids) {
    params.ids = JSON.stringify(filter.ids);
    clauses.push('"$stable_id" IN (SELECT value FROM json_each(:ids))');
  }
  if (filter.instanceIds) {
    params.instances = JSON.stringify(filter.instanceIds);
    clauses.push('"$record_id" IN (SELECT value FROM json_each(:instances))');
  }
  if (filter.characterIds) {
    params.people = JSON.stringify(filter.characterIds);
    clauses.push(participantFilter(key));
  }
  if (filter.status !== undefined) {
    params.status = filter.status;
    clauses.push("status=:status");
  }
  if (filter.endedBy !== undefined) {
    params.until = filter.endedBy;
    clauses.push(
      "datetime(start_time)<=datetime(end_time) AND datetime(end_time)<=datetime(:until)",
    );
  }
  if (filter.startedFrom !== undefined) {
    params.start = filter.startedFrom;
    clauses.push("datetime(start_time)>=datetime(:start)");
  }
  const where = clauses.length ? " WHERE " + clauses.join(" AND ") : "";
  const order =
    filter.order === "endTimeDesc"
      ? 'datetime(end_time) DESC,"$stable_id" DESC'
      : '"$created_at","$stable_id"';
  const columns = filter.columns
    ? ["$record_id", "$stable_id", "$display_text", ...filter.columns].map(q).join(",")
    : "*";
  return read(
    `SELECT ${columns} FROM ${q(key)}${where} ORDER BY ${order}`,
    params,
    filter.offset,
    filter.limit,
  );
}

export function openMemoryReader(schema: DatabaseSchema, query: ExecuteQuery): SourceReader {
  const read = pageQuery(query);
  function table(key: string) {
    const table = schema.objects.find((t) => t.name === key);
    if (!table) {
      throw new Error(`缺少启用的 ${key} 表`);
    }
    return table;
  }
  return {
    schema,
    table,
    async count(key) {
      const [row] = await read(`SELECT count(*) AS total FROM ${q(table(key).name)}`, {}, 0, 1);
      return Number(row!.total);
    },
    async page({ table: key, limit, offset }) {
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 200) {
        throw new Error("源表分页数量须在 1 至 200 之间");
      }
      const rows = await read(
        `SELECT * FROM ${q(table(key).name)} ORDER BY "$stable_id"`,
        {},
        offset,
        limit + 1,
      );
      return {
        table: key,
        offset,
        rows: rows.slice(0, limit),
        nextOffset: rows.length > limit ? offset + limit : null,
      };
    },
    rows: (key, filter = {}) => {
      const source = table(key);
      if (filter.columns?.some((name) => !source.columns.some((c) => c.name === name))) {
        throw new Error("字段不可用：" + key);
      }
      return selectRecords(read, source.name, filter);
    },
    story: () =>
      readTimeline(
        read,
        schema.objects.some((t) => t.name === "plot_recap"),
      ),
    index: (endedBy) => readIndex(read, endedBy),
  };
}

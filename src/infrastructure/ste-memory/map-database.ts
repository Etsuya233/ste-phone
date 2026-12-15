import type {
  DatabaseColumn,
  DatabaseObject,
  DatabaseSchema,
} from "../../apps/data-source/database.ts";
import type {
  MemoryDatabaseDescription,
  MemoryField,
  MemoryTable,
} from "./public-read-contract.ts";

const systemColumns = [
  ["$record_id", "当前实例记录 ID，用于关联查询"],
  ["$stable_id", "稳定记录 ID，用于跨导入和分支的持久引用"],
  ["$display_text", "记录上次提交时的显示文本"],
  ["$created_at", "记录创建时间，不代表剧情时间"],
  ["$updated_at", "记录更新时间"],
] as const;

function fieldColumn(field: MemoryField, tables: ReadonlyMap<string, MemoryTable>): DatabaseColumn {
  const multiple = ["multi_reference", "multi_select", "short_text_list"].includes(field.type);
  const target = field.referenceTableId ? tables.get(field.referenceTableId) : undefined;
  const reference = target
    ? Object.freeze({ table: target.key, column: "$record_id", multiple })
    : undefined;
  // 只传递取材和展示需要的元数据，避免将源端提示词等附加配置带入地图目录。
  const { id, tableId, key, name, type, enabled, position, referenceTableId } = field;
  return {
    name: key,
    field: Object.freeze({ id, tableId, key, name, type, enabled, position, referenceTableId }),
    type: ["integer", "boolean"].includes(type) ? "INTEGER" : type === "decimal" ? "REAL" : "TEXT",
    description: `${name} · ${type}${multiple ? " · JSON 数组，可用 json_each 展开" : ""}${referenceTableId && !target ? " · 引用目标表未公开或不可用，保留原始 ID" : ""}`,
    reference,
  };
}

/** 结构按公开表键原样映射。业务字段不兼容只影响相应业务查询，数据库仍能查看源表。 */
export function mapMemoryDatabase(schema: MemoryDatabaseDescription): DatabaseSchema {
  const tables = new Map(
    schema.tables.filter((table) => table.enabled).map((table) => [table.id, table]),
  );
  const objects = [...tables.values()].map(
    ({ id, key, name, enabled, displayStrategy }): DatabaseObject => {
      const columns = schema.columns[key];
      if (!columns?.includes("$stable_id")) {
        throw new Error(`Memory 公开表缺少 $stable_id，请升级 Memory：${key}`);
      }
      const fields = schema.fields
        .filter((field) => field.tableId === id && field.enabled && columns.includes(field.key))
        .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
      return {
        name: key,
        kind: "table",
        table: Object.freeze({
          id,
          key,
          name,
          enabled,
          displayStrategy: displayStrategy && Object.freeze({ ...displayStrategy }),
        }),
        description: name,
        columns: [
          ...systemColumns
            .filter(([column]) => columns.includes(column))
            .map(([name, description]): DatabaseColumn => ({ name, description, type: "TEXT" })),
          ...fields.map((field) => fieldColumn(field, tables)),
        ],
      };
    },
  );
  return {
    sourceId: "ste-memory",
    scopeId: schema.space.id,
    stableScopeId: schema.space.stableId,
    name: schema.space.name,
    schemaVersion: 1,
    schemaKey: schema.schemaKey,
    databaseKey: schema.databaseKey,
    objects,
  };
}

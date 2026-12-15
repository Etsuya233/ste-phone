import type { DatabaseObject, SourceField, SqlValue } from "./database.ts";
import type { Row, SourceReader } from "./ports/source-reader.ts";
import type { BrowseRecord, DisplayField, RecordLink } from "./story-model.ts";
import { characterProfile, profileText, strings } from "./character-profiles.ts";
import type { CharacterOverride, CharacterTextField } from "./character-overrides.ts";
import { schemaIssue } from "./story-schema.ts";

export type Overrides = Readonly<Record<string, CharacterOverride>>;
type Links = Map<string, Map<string, RecordLink>>;
function references(field: SourceField, value: SqlValue | undefined) {
  if (value == null) {
    return [];
  }
  return field.type === "multi_reference" ? strings(value) : [String(value)];
}
function valueText(field: SourceField, raw: SqlValue) {
  if (raw === null) {
    return null;
  }
  if (field.type === "boolean") {
    return raw ? "是" : "否";
  }
  if (field.type === "short_text_list" || field.type === "multi_select") {
    return strings(raw).join("、");
  }
  return String(raw);
}
function fieldsOf(table: DatabaseObject) {
  return table.columns.flatMap((c) => (c.field ? [c.field] : []));
}
function displayFields(table: DatabaseObject) {
  const strategy = table.table?.displayStrategy;
  if (!strategy) {
    return [];
  }
  const ids =
    strategy.type === "field"
      ? [strategy.fieldId]
      : [...strategy.template.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1]!);
  const fields = fieldsOf(table);
  return ids.map((id) => {
    const field = fields.find((f) => f.id === id);
    if (!field) {
      throw new Error(`显示策略引用了不可用字段：${table.name}.${id}`);
    }
    return field;
  });
}
function titleOf(table: DatabaseObject, row: Row, fields: readonly DisplayField[]) {
  const strategy = table.table?.displayStrategy;
  if (!strategy) {
    return String(row.$display_text ?? row.$stable_id);
  }
  const values = new Map(fields.map((f) => [f.key, f.value]));
  const byId = (id: string) =>
    values.get(table.columns.find((c) => c.field?.id === id)?.name ?? "") ?? "";
  const title =
    strategy.type === "field"
      ? byId(strategy.fieldId)
      : strategy.template.replace(/\{([^{}]+)\}/g, (_, id: string) => byId(id));
  return title || String(row.$stable_id);
}
function overrideFor(table: DatabaseObject, row: Row, overrides: Overrides) {
  const id = String(row.$stable_id);
  return table.name === "characters" && Object.hasOwn(overrides, id) ? overrides[id] : undefined;
}

function renderFields(
  table: DatabaseObject,
  row: Row,
  fields: SourceField[],
  links: Links,
  overrides: Overrides,
) {
  const override = overrideFor(table, row, overrides);
  return fields.map((field): DisplayField => {
    const key = field.key;
    const raw = row[key] ?? null;
    const common = { key, label: field.name, raw, type: field.type };
    if (field.type.endsWith("_reference")) {
      const targets = links.get(field.referenceTableId!);
      const ids = references(field, raw);
      const refs = ids.map((id) => targets?.get(id));
      return {
        ...common,
        missingLinks: refs.filter((r) => !r).length,
        links: refs.filter((v): v is RecordLink => !!v),
        value: refs.map((r) => r?.title ?? "引用已失效").join("、") || null,
      };
    }
    const value =
      override && Object.hasOwn(override, key) && key !== "avatar"
        ? override[key as CharacterTextField]
        : undefined;
    return { ...common, links: [], value: value ?? valueText(field, raw) };
  });
}

/** 每一层按目标表批量解析。递归时只取显示策略涉及的列，不展开目标的整张关系网。 */
async function resolveLinks(
  reader: SourceReader,
  rows: Row[],
  fields: SourceField[],
  overrides: Overrides,
  visited: string[],
): Promise<Links> {
  const groups = new Map<string, Set<string>>();
  for (const field of fields) {
    if (!field.referenceTableId) {
      continue;
    }
    const ids = groups.get(field.referenceTableId) ?? new Set<string>();
    for (const row of rows) {
      for (const id of references(field, row[field.key])) {
        ids.add(id);
      }
    }
    if (ids.size) {
      groups.set(field.referenceTableId, ids);
    }
  }
  const links: Links = new Map();
  for (const [tableId, ids] of groups) {
    const target = reader.schema.objects.find((t) => t.table?.id === tableId);
    if (!target) {
      continue;
    }
    if (visited.includes(tableId)) {
      throw new Error("显示策略存在循环引用：" + target.name);
    }
    const labels = displayFields(target);
    const records = await reader.rows(target.name, {
      instanceIds: [...ids],
      columns: labels.map((f) => f.key),
    });
    const nested = await resolveLinks(reader, records, labels, overrides, [...visited, tableId]);
    const names = new Map<string, RecordLink>();
    for (const record of records) {
      const rendered = renderFields(target, record, labels, nested, overrides);
      names.set(String(record.$record_id), {
        table: target.name,
        id: String(record.$stable_id),
        title: titleOf(target, record, rendered),
      });
    }
    links.set(tableId, names);
  }
  return links;
}
export async function displaySource(
  reader: SourceReader,
  table: DatabaseObject,
  rows: Row[],
  overrides: Overrides,
): Promise<BrowseRecord[]> {
  const fields = fieldsOf(table);
  const links = await resolveLinks(reader, rows, fields, overrides, []);
  const characters = table.name === "characters" && !schemaIssue(reader.schema, table.name);
  return rows.map((row) => {
    const rendered = renderFields(table, row, fields, links, overrides);
    const person = characters
      ? characterProfile(row, rendered, overrideFor(table, row, overrides))
      : undefined;
    return {
      table: table.name,
      id: String(row.$stable_id),
      title: person?.name ?? titleOf(table, row, rendered),
      text: profileText(rendered),
      fields: rendered,
      person,
    };
  });
}

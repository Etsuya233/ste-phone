import type { DatabaseSchema, SourceField } from "./database.ts";
type FieldSpec = SourceField["type"] | readonly [SourceField["type"], string];
interface Definition {
  label: string;
  fields: Record<string, FieldSpec>;
  optional?: Record<string, FieldSpec>;
}
const participants = ["multi_reference", "characters"] as const;
const places = ["multi_reference", "locations"] as const;
const person = ["single_reference", "characters"] as const;
const entry = {
  summary: "short_text",
  details: "long_text",
  start_time: "datetime",
  end_time: "datetime",
} as const;

/** 缺少扩展列的旧空间仍可读取核心字段。列存在时检查类型和引用目标。 */
export const storyTables: ReadonlyMap<string, Definition> = new Map<string, Definition>([
  [
    "characters",
    {
      label: "人物",
      fields: {
        name: "short_text",
        personality: "long_text",
        background: "long_text",
        current_status: "long_text",
      },
      optional: { aliases: "short_text_list", role: "short_text", appearance: "long_text" },
    },
  ],
  [
    "relationships",
    {
      label: "人际关系",
      fields: {
        character_a: person,
        character_b: person,
        summary: "long_text",
        key_facts: "long_text",
      },
    },
  ],
  [
    "locations",
    { label: "地点", fields: { name: "short_text", position: "short_text", details: "long_text" } },
  ],
  [
    "items",
    {
      label: "物品",
      fields: {
        name: "short_text",
        key_attributes: "long_text",
        owner: person,
        status: "long_text",
      },
      optional: { current_location: ["single_reference", "locations"] },
    },
  ],
  [
    "chronicle",
    {
      label: "纪要",
      fields: { ...entry, related_characters: participants },
      optional: {
        related_locations: places,
        key_dialogue: "long_text",
        plot_summary: ["single_reference", "plot_summaries"],
      },
    },
  ],
  [
    "important_events",
    {
      label: "重要事件",
      fields: {
        name: "short_text",
        details: "long_text",
        start_time: "datetime",
        end_time: "datetime",
        related_characters: participants,
        outcome: "long_text",
      },
      optional: { related_locations: places },
    },
  ],
  [
    "story_state",
    {
      label: "世界状态",
      fields: {
        name: "short_text",
        current_time: "datetime",
        current_location: "short_text",
        weather: "short_text",
        clothing: "short_text",
        other_scenes: "long_text",
      },
    },
  ],
  ["plot_summaries", { label: "剧情总结", fields: entry }],
  [
    "plot_recap",
    {
      label: "前情提要",
      fields: { details: "long_text", covered_summary: ["single_reference", "plot_summaries"] },
    },
  ],
  [
    "information_gap",
    {
      label: "信息差",
      fields: {
        name: "short_text",
        fact: "long_text",
        knowledge: "long_text",
        related_characters: participants,
        status: "single_select",
      },
    },
  ],
]);

export function schemaIssue(schema: DatabaseSchema, key: string, part?: Record<string, FieldSpec>) {
  const def = storyTables.get(key);
  const table = schema.objects.find((t) => t.name === key);
  if (!table) {
    return `缺少启用的 ${key} 表`;
  }
  if (!def) {
    return;
  }
  const specs = part ?? { ...def.fields, ...def.optional };
  for (const [name, spec] of Object.entries(specs)) {
    const column = table.columns.find((c) => c.name === name);
    if (!part && !column && def.optional?.[name]) {
      continue;
    }
    const [type, target] = typeof spec === "string" ? [spec] : spec;
    if (column?.field?.type !== type) {
      return `字段缺失或类型不符：${key}.${name}（需要 ${type}）`;
    }
    if (target && column.reference?.table !== target) {
      return `引用目标不兼容：${key}.${name}（需要 ${target}）`;
    }
  }
}
export function requireTable(
  schema: DatabaseSchema,
  key: string,
  part?: Record<string, FieldSpec>,
) {
  const error = schemaIssue(schema, key, part);
  if (error) {
    throw new Error(error);
  }
}
export function checkTimeline(schema: DatabaseSchema) {
  requireTable(schema, "plot_summaries");
  requireTable(schema, "chronicle", {
    ...entry,
    plot_summary: ["single_reference", "plot_summaries"],
  });
  if (schema.objects.some((t) => t.name === "plot_recap")) {
    requireTable(schema, "plot_recap");
  }
}

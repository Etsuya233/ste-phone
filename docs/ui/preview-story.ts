import { memorySnapshotFixture } from "../../tests/fixtures/memory-snapshot.ts";
import { relatedBackgroundSnapshot } from "../../tests/fixtures/related-background-snapshot.ts";
import type {
  MemoryField,
  MemoryRecord,
  MemorySnapshot,
  MemoryTable,
} from "../../src/infrastructure/ste-memory/public-read-contract.ts";

const names = {
  locations: "地点",
  plot_recap: "前情提要",
  information_gap: "信息差",
};

type FieldSpec = [key: string, name: string, type: MemoryField["type"], target?: string];
const additions: Record<string, FieldSpec[]> = {
  characters: [
    ["role", "身份", "short_text"],
    ["appearance", "外貌", "long_text"],
  ],
  chronicle: [
    ["key_dialogue", "重要对话", "long_text"],
    ["related_locations", "地点", "multi_reference", "locations"],
  ],
  important_events: [["related_locations", "地点", "multi_reference", "locations"]],
  items: [["current_location", "当前位置", "single_reference", "locations"]],
  locations: [
    ["name", "名称", "short_text"],
    ["position", "位置", "short_text"],
    ["details", "描述", "long_text"],
  ],
  plot_recap: [
    ["details", "提要正文", "long_text"],
    ["covered_summary", "已覆盖至", "single_reference", "plot_summaries"],
  ],
  information_gap: [
    ["name", "名称", "short_text"],
    ["fact", "事实", "long_text"],
    ["related_characters", "相关人物", "multi_reference", "characters"],
    ["knowledge", "认知现状", "long_text"],
    ["status", "状态", "single_select"],
  ],
};

function extendSchema(base: MemorySnapshot) {
  const tables = Object.entries(names).map(([key, name]): MemoryTable => ({
    id: `table-${key}`,
    key,
    name,
    enabled: true,
    displayStrategy:
      key === "plot_recap"
        ? { type: "template", template: "前情提要（截至 {plot_recap.covered_summary}）" }
        : { type: "field", fieldId: `${key}.name` },
  }));
  const fields = Object.entries(additions).flatMap(([table, specs]) => {
    const tableId = `table-${table}`;
    const count = base.fields.filter((field) => field.tableId === tableId).length;
    return specs.map(([key, name, type, target], index): MemoryField => ({
      id: `${table}.${key}`,
      tableId,
      key,
      name,
      type,
      enabled: true,
      position: count + index,
      referenceTableId: target ? `table-${target}` : null,
    }));
  });
  return { tables: [...base.tables, ...tables], fields: [...base.fields, ...fields] };
}

/** 预览保留旧空间样例，并覆盖新预设的提要边界、引用和有效/过期信息差。 */
export function previewStory(mode: string | null): MemorySnapshot {
  const cloned = mode === "related";
  const base = cloned ? relatedBackgroundSnapshot(true) : memorySnapshotFixture(mode === "empty");
  if (mode === "legacy") {
    return base;
  }
  const schema = extendSchema(base);
  if (mode === "empty") {
    return { ...base, ...schema };
  }
  const instance = (id: string) => (cloned ? `instance-${id}` : id);
  function record(stableId: string, table: string, payload: MemoryRecord["payload"]): MemoryRecord {
    return {
      id: instance(stableId),
      stableId,
      tableId: `table-${table}`,
      createdAt: "2026-10-29T08:00:00.000Z",
      displayText: String(payload.name ?? payload.summary ?? "前情提要"),
      payload: Object.fromEntries(
        Object.entries(payload).map(([key, value]) => [`${table}.${key}`, value]),
      ),
    };
  }
  const extras: Record<string, MemoryRecord["payload"]> = {
    red: { "characters.role": "文学社成员", "characters.appearance": "常戴着红色发夹。" },
    notebook: { "items.current_location": instance("library") },
    reading: { "important_events.related_locations": [instance("library")] },
    "event-1": {
      "chronicle.related_locations": [instance("library")],
      "chronicle.key_dialogue": "小蓝：明天我带稿件来。",
      "chronicle.end_time": "2026-10-30 16:40:00",
    },
  };
  const records = [
    ...(mode === "poker"
      ? [
          record("poker-xia", "characters", {
            name: "乔夏",
            background: "偏爱快节奏，喜欢和朋友打牌。",
          }),
          record("poker-ming", "characters", {
            name: "阿明",
            background: "打牌时沉得住气，喜欢观察牌局。",
          }),
        ]
      : []),
    ...base.records.map((row) => ({
      ...row,
      payload: { ...row.payload, ...extras[row.stableId] },
    })),
    record("library", "locations", {
      name: "学校图书馆",
      position: "教学楼东侧",
      details: "二楼有一间安静的自习室。",
    }),
    record("summary-1", "plot_summaries", {
      summary: "文学社成立",
      details: "两人在文学社第一次见面。",
    }),
    record("summary-2", "plot_summaries", {
      summary: "校刊发稿",
      details: "她们一起交出了校刊的第一版校样。",
    }),
    record("recap", "plot_recap", {
      details: "小红和小蓝在文学社结识。",
      covered_summary: instance("summary-1"),
    }),
    record("gift", "information_gap", {
      name: "朗读会的惊喜",
      fact: "小红为小蓝准备了书签。",
      related_characters: [instance("red"), instance("blue")],
      knowledge: "小红清楚准备了什么，小蓝还不知道。",
      status: "有效",
    }),
    record("deadline", "information_gap", {
      name: "截稿日期",
      fact: "截稿时间推迟了一天。",
      related_characters: [instance("red")],
      knowledge: "双方都已收到通知。",
      status: "已消除",
    }),
  ];
  return { ...base, ...schema, records };
}

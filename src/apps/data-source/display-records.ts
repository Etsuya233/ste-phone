import type { BrowseRecord, BrowseTable } from "./public.ts";

import { storyTables } from "./story-schema.ts";

export const personLinks = new Map(
  Object.entries({
    relationships: "人际关系",
    items: "持有物品",
    chronicle: "参与纪要",
    important_events: "重要事件",
    information_gap: "相关信息差",
  }),
);

export function tableTitle(tables: readonly BrowseTable[], key: string) {
  return storyTables.get(key)?.label ?? tables.find((table) => table.key === key)?.label ?? key;
}

export function catalogSections(tables: readonly BrowseTable[]) {
  function select(keys: string[]) {
    return keys.flatMap((key) => tables.filter((table) => table.key === key));
  }
  return [
    { title: "人物与事物", tables: select(["characters", "relationships", "locations", "items"]) },
    {
      title: "剧情",
      showContext: true,
      tables: select([
        "chronicle",
        "important_events",
        "plot_summaries",
        "plot_recap",
        "information_gap",
      ]),
    },
    { title: "自定义资料", tables: tables.filter((table) => !storyTables.has(table.key)) },
  ];
}

const labels = new Map(
  Object.entries({
    name: "名称",
    aliases: "别名",
    role: "身份",
    appearance: "外貌",
    personality: "性格",
    background: "背景",
    current_status: "近况",
    summary: "概述",
    details: "正文",
    start_time: "开始时间",
    end_time: "结束时间",
    related_characters: "相关人物",
    related_locations: "相关地点",
    key_attributes: "描述",
    owner: "持有者",
    status: "状态",
    character_a: "人物 A",
    character_b: "人物 B",
    key_facts: "过往经历",
    position: "位置",
    current_location: "当前位置",
    key_dialogue: "重要对话",
    plot_summary: "所属总结",
    outcome: "进展与结果",
    current_time: "剧情时间",
    weather: "天气",
    clothing: "当日着装",
    other_scenes: "其他场景",
    covered_summary: "已覆盖至",
    fact: "事实",
    knowledge: "认知现状",
  }),
);

/** 去除与标题重复的主字段，保留引用入口和自定义字段。复制直接使用记录正文。 */
export function displayFields(record: BrowseRecord) {
  return record.fields.flatMap((field) => {
    const { key, label, value, links } = field;
    if (
      !links.length &&
      (!value || ((key === "name" || key === "summary") && value === record.title))
    ) {
      return [];
    }
    return [{ ...field, label: label === key ? (labels.get(key) ?? label) : label }];
  });
}

import assert from "node:assert/strict";
import test from "node:test";
import type { BrowseRecord, DisplayField } from "./public.ts";
import { displayFields, catalogSections, tableTitle } from "./display-records.ts";

test("展示使用结构化原值，不拆分含冒号的多行正文，保留自定义标签和同名引用", () => {
  const link = { table: "characters", id: "student", title: "小红" };
  const text = "校对\n小蓝：明天我带稿件来。";
  const field = (key: string, value: string): DisplayField => ({
    key,
    label: key,
    raw: value,
    value,
    links: [],
    type: "short_text",
  });
  const record: BrowseRecord = {
    id: "event",
    table: "chronicle",
    title: "小红",
    text: "summary：小红\ndetails：" + text,
    fields: [
      field("summary", "小红"),
      field("details", text),
      { ...field("school", "一中"), label: "学校" },
      { ...field("related_characters", "小红"), type: "multi_reference", links: [link] },
    ],
  };
  const displayed = displayFields(record);
  assert.deepEqual(
    displayed.map(({ label, value }) => [label, value]),
    [
      ["正文", text],
      ["学校", "一中"],
      ["相关人物", "小红"],
    ],
  );
  assert.equal(displayed[2]!.links[0], link);
  assert.equal(record.text, "summary：小红\ndetails：" + text);
});

test("目录分组不丢失缺表原因，自定义表与系统字段同名时仍可浏览", () => {
  const tables = [
    { key: "items", label: "物品", count: null, error: "未启用" },
    { key: "constructor", label: "自定义表", count: 2 },
    { key: "story_state", label: "世界状态", count: 1 },
    { key: "plot_recap", label: "前情提要", count: 1 },
    { key: "characters", label: "人物", count: 0 },
  ];
  const sections = catalogSections(tables);
  assert.deepEqual(
    sections.map(({ tables }) => tables.map((table) => table.key)),
    [["characters", "items"], ["plot_recap"], ["constructor"]],
  );
  assert.equal(tableTitle(tables, "constructor"), "自定义表");
  assert.equal(sections[0]!.tables[1]!.error, "未启用");
});

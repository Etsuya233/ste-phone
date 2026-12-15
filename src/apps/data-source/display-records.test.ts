import assert from "node:assert/strict";
import test from "node:test";
import type { PhoneBackground } from "./background.ts";
import { displayRecords } from "./display-records.ts";

test("资料展示翻译标签、去重标题，复制和搜索保留原始正文", () => {
  const data: PhoneBackground = {
    sourceId: "sample",
    scopeId: "chat",
    stableScopeId: "space",
    characters: [
      {
        id: "red",
        name: "小红",
        profileText: "name：小红\naliases：社长\ncurrent_status：在校\nschool：一中",
        fields: [
          { key: "name", label: "name", value: "小红" },
          { key: "aliases", label: "aliases", value: "社长" },
          { key: "current_status", label: "current_status", value: "在校" },
          { key: "school", label: "学校", value: "一中" },
        ],
      },
    ],
    chronicles: [
      {
        id: "event",
        title: "校刊",
        content: "summary：校刊\ndetails：校对\n第二段\nrelated_characters：小红",
      },
    ],
    items: [
      { id: "item", name: "书包", description: "名称：书包\nowner：小红\nkey_attributes：蓝色" },
    ],
  };
  const person = displayRecords(data, "characters")[0]!;
  const event = displayRecords(data, "chronicles")[0]!;
  const item = displayRecords(data, "items")[0]!;
  assert.equal(person.text, data.characters[0]!.profileText);
  assert.equal(event.text, data.chronicles[0]!.content);
  assert.equal(item.text, data.items[0]!.description);
  assert.deepEqual(person.fields, [
    { label: "别名", value: "社长" },
    { label: "现状", value: "在校" },
    { label: "学校", value: "一中" },
  ]);
  assert.deepEqual(event.fields, [
    { label: "内容", value: "校对\n第二段" },
    { label: "相关人物", value: "小红" },
  ]);
  assert.deepEqual(item.fields, [
    { label: "持有者", value: "小红" },
    { label: "特征", value: "蓝色" },
  ]);
});

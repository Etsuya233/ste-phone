import assert from "node:assert/strict";
import test from "node:test";
import type { PhoneBackground } from "./background.ts";
import { displayRecords, recordText } from "./display-records.ts";

test("资料正文使用中文标签，标题只出现一次，并保留自定义字段和段落", () => {
  const data: PhoneBackground = {
    sourceId: "sample",
    scopeId: "chat",
    stableScopeId: "space",
    characters: [
      {
        id: "red",
        name: "小红",
        profileText: "name：小红",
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
  assert.equal(
    recordText(displayRecords(data, "characters")[0]!),
    "小红\n别名：社长\n现状：在校\n学校：一中",
  );
  assert.equal(
    recordText(displayRecords(data, "chronicles")[0]!),
    "校刊\n内容：校对\n第二段\n相关人物：小红",
  );
  assert.equal(recordText(displayRecords(data, "items")[0]!), "书包\n持有者：小红\n特征：蓝色");
  assert.equal(data.characters[0]!.profileText, "name：小红");
});

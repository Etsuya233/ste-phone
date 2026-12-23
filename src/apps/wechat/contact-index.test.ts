import assert from "node:assert/strict";
import test from "node:test";
import { contactGroups, contactInitial } from "./contact-index.ts";

test("通讯录按拼音与拉丁字母共用索引，数字和符号排在最后", () => {
  assert.deepEqual(
    [
      "阿青",
      "白川",
      "李子",
      "欧阳",
      "小白",
      "赵一",
      "叶",
      "周",
      "Éva",
      " ivy",
      "Ｕｎｏ",
      "Vera",
      "1号",
      "🍵",
    ].map(contactInitial),
    ["A", "B", "L", "O", "X", "Z", "Y", "Z", "E", "I", "U", "V", "#", "#"],
  );
  const people = ["赵一", "白川", "2号", "Bai", "Ari", "🍎"].map((name) => ({ name }));
  const groups = contactGroups(people, "");
  assert.deepEqual([...groups.keys()], ["A", "B", "Z", "#"]);
  assert.equal(groups.get("B")!.length, 2);
  assert.deepEqual([...contactGroups(people, "  aI ").keys()], ["B"]);
});

test("通讯录不合并同名人物，搜索没有结果时清空索引", () => {
  const people = [
    { id: "1", name: "小蓝" },
    { id: "2", name: "小蓝" },
  ];
  assert.deepEqual(
    contactGroups(people, "蓝")
      .get("X")!
      .map((row) => row.person.id),
    ["1", "2"],
  );
  assert.equal(contactGroups(people, "小红").size, 0);
});

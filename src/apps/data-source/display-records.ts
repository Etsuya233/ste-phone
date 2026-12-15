import type { CharacterProfile, PhoneBackground } from "./background.ts";

export const categoryNames = { characters: "人物", chronicles: "纪要", items: "物品" } as const;
export type Category = keyof typeof categoryNames;
export interface DisplayRecord {
  id: string;
  category: Category;
  title: string;
  fields: { label: string; value: string }[];
  person?: CharacterProfile;
}

const labels = new Map(
  Object.entries({
    name: "姓名",
    aliases: "别名",
    personality: "性格",
    background: "背景",
    current_status: "现状",
    summary: "摘要",
    details: "内容",
    start_time: "开始时间",
    end_time: "结束时间",
    related_characters: "相关人物",
    key_attributes: "特征",
    owner: "持有者",
    status: "状态",
  }),
);

function fieldLabel(label: string) {
  return labels.get(label) ?? (/^[a-z][a-z0-9_]*$/i.test(label) ? "补充资料" : label);
}

// 纪要与物品的视图提供按行拼接的正文。只在展示层替换标签，保留自定义字段和多行内容。
function textFields(text: string, title: string) {
  const fields: DisplayRecord["fields"] = [];
  for (const line of text.split(/\r?\n/)) {
    const split = line.indexOf("：");
    if (split > 0) {
      const raw = line.slice(0, split);
      fields.push({ label: fieldLabel(raw), value: line.slice(split + 1) });
    } else if (fields.length) {
      fields.at(-1)!.value += "\n" + line;
    } else if (line) {
      fields.push({ label: "内容", value: line });
    }
  }
  return fields.filter(
    ({ label, value }) =>
      value !== title ||
      !["姓名", "名称", "物品名称", "摘要", "标题", "概要", "纪要"].includes(label),
  );
}

export function displayRecords(data: PhoneBackground, category: Category): DisplayRecord[] {
  switch (category) {
    case "characters":
      return data.characters.map((person) => ({
        id: person.id,
        title: person.name,
        category,
        person,
        fields:
          person.fields?.flatMap(({ key, label, value }) =>
            key !== "name" && value ? [{ label: labels.get(key) ?? fieldLabel(label), value }] : [],
          ) ?? textFields(person.profileText, person.name),
      }));
    case "chronicles":
      return data.chronicles.map((entry) => ({
        id: entry.id,
        title: entry.title,
        category,
        fields: textFields(entry.content, entry.title),
      }));
    case "items":
      return data.items.map((entry) => ({
        id: entry.id,
        title: entry.name,
        category,
        fields: textFields(entry.description, entry.name),
      }));
  }
}

export function recordText(entry: DisplayRecord) {
  return [entry.title, ...entry.fields.map((field) => field.label + "：" + field.value)].join("\n");
}

import type { CharacterProfile } from "./background.ts";
import type { CharacterOverride, CharacterTextField } from "./character-overrides.ts";
import type { DisplayField } from "./story-model.ts";
import type { Row } from "./ports/source-reader.ts";
import type { SqlValue } from "./database.ts";

export function strings(value: SqlValue | undefined): string[] {
  if (value == null) {
    return [];
  }
  const result: unknown = JSON.parse(String(value));
  if (!Array.isArray(result) || result.some((v) => typeof v !== "string")) {
    throw new Error("资料多值字段格式错误");
  }
  return result;
}
export function profileText(fields: readonly DisplayField[]) {
  return fields
    .flatMap(({ label, value }) => (value ? [`${label}：${value}`] : []))
    .join("\n")
    .trimEnd();
}
export function characterProfile(
  row: Row,
  fields: readonly DisplayField[],
  override?: CharacterOverride,
): CharacterProfile {
  const name = fields.find((f) => f.key === "name")?.value;
  if (!name) {
    throw new Error("人物缺少姓名");
  }
  const values = Object.fromEntries(fields.map((f) => [f.key, f.value]));
  return Object.freeze({
    id: String(row.$stable_id),
    name,
    profileText: profileText(fields),
    aliases: strings(row.aliases),
    role: values.role ?? null,
    appearance: values.appearance ?? null,
    personality: values.personality ?? null,
    background: values.background ?? null,
    currentStatus: values.current_status ?? null,
    fields: Object.freeze(
      fields.map(({ key, label, value }) => Object.freeze({ key, label, value })),
    ),
    overriddenFields: override
      ? (Object.keys(override).filter((k) => k !== "avatar") as CharacterTextField[])
      : undefined,
    avatar: override?.avatar && Object.freeze({ ...override.avatar }),
  });
}

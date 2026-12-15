import type { StoryRecords } from "./story-records.ts";
import type { RelatedBackground } from "./related-background.ts";

/** 只围绕参与者查询一次关联；第三人的姓名和简介不会触发新一轮人物扩展。 */
export async function readRelatedBackground(
  data: StoryRecords,
  participants: readonly string[],
): Promise<RelatedBackground> {
  const characterIds = [...new Set(participants)];
  if (!characterIds.length) {
    throw new Error("关联资料至少需要一位参与人物");
  }
  const [relationships, items, events] = await Promise.all([
    data.relationships({ characterIds }),
    data.items({ holderIds: characterIds }),
    data.events({ characterIds }),
  ]);
  const ids = new Set([
    ...characterIds,
    ...relationships.flatMap((r) => [r.characterAId, r.characterBId]),
    ...events.flatMap((e) => e.characterIds),
  ]);
  const people = new Map((await data.people([...ids])).map((p) => [p.id, p]));
  if (people.size !== ids.size) {
    throw new Error("参与人物已不在当前资料范围内");
  }
  const person = (id: string) => ({ id, name: people.get(id)!.name });
  const otherCharacters = [...ids]
    .filter((id) => !characterIds.includes(id))
    .map((id) => {
      const { name, personality, background, currentStatus, role, aliases, appearance } =
        people.get(id)!;
      return {
        id,
        name,
        personality: personality ?? null,
        background: background ?? null,
        currentStatus: currentStatus ?? null,
        role,
        aliases,
        appearance,
      };
    });
  const locations = [
    ...new Set([
      ...items.flatMap((i) => (i.locationId ? [i.locationId] : [])),
      ...events.flatMap((e) => e.locationIds),
    ]),
  ];
  return {
    relationships: relationships.map(({ characterAId, characterBId, ...row }) => ({
      ...row,
      characterA: person(characterAId),
      characterB: person(characterBId),
    })),
    heldItems: items.map(({ holderId, ...row }) => ({ ...row, holder: person(holderId!) })),
    importantEvents: events.map(({ characterIds, ...row }) => ({
      ...row,
      characters: characterIds.map(person),
    })),
    otherCharacters,
    ...(locations.length ? { locations: await data.locations({ ids: locations }) } : {}),
  };
}

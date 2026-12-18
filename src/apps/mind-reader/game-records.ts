import { migrateData } from "../../core/storage/migrations.ts";
import type { CharacterProfile, DataAppPublic, DataScope } from "../data-source/public.ts";
import { isGalleryImageReference } from "../gallery/public.ts";
import { validateTranscript } from "./mind-reader.ts";
import type { SessionTrigger } from "../game-sdk/public.ts";

export const categories = ["不限范围", "现实人物", "虚构人物", "我们的世界"] as const;
export type Category = (typeof categories)[number];
export type GamePerson = Pick<CharacterProfile, "id" | "name" | "avatar">;
export type PlayerEvent = { type: "chat" | "answer" | "verdict"; text: string };
export type PartnerEvent = {
  type: "say" | "expression" | "question" | "guess" | "requestHint";
  text: string;
};
export type GameEvent = PlayerEvent | PartnerEvent;
export type TurnTrigger = SessionTrigger<PlayerEvent["type"]>;
export const triggerLabels: Record<TurnTrigger, string> = {
  start: "游戏开始",
  answer: "回答问题",
  chat: "玩家发言",
  verdict: "判定猜测",
  resume: "继续游戏",
  idle: "主动提醒",
};
export interface Game {
  id: string;
  player: GamePerson;
  partner: GamePerson;
  createdAt: number;
  finishedAt?: number;
  category: Category;
  secret?: string;
  events: GameEvent[];
  /** 胜负按玩家视角记录。认输不占提问或猜测次数。 */
  result?: "won" | "lost" | "resigned" | "partnerResigned";
}
export interface Setup {
  playerId: string;
  partnerId: string;
  category: Category;
  secret?: string;
}

export function newGame(
  people: readonly GamePerson[],
  { playerId, partnerId, category, secret }: Setup,
): Game {
  const player = people.find((p) => p.id === playerId);
  const partner = people.find((p) => p.id === partnerId);
  if (
    !player ||
    !partner ||
    player === partner ||
    !categories.includes(category) ||
    (secret && secret.length > 100)
  ) {
    throw new Error("请检查人物、范围和答案");
  }
  return {
    // 局域网 HTTP 下也能使用 getRandomValues。
    id: Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join(""),
    category,
    player,
    partner,
    secret: secret?.trim() || undefined,
    createdAt: Date.now(),
    events: [],
  };
}

export interface GameScope {
  query: DataScope;
  chatId: string;
  space: string;
}

export async function readRoster(data: DataAppPublic, query: DataScope) {
  const [identity, profiles] = await Promise.all([
    data.identity(query),
    data.readCharacters(query),
  ]);
  // 与旧存档保持相同的稳定空间键，只有人物身份和头像进入对局。
  return {
    space: JSON.stringify([identity.sourceId, identity.stableScopeId]),
    people: profiles.map(({ id, name, avatar }) => ({ id, name, avatar })),
  };
}

export interface GameData {
  version: 1;
  games: Game[];
}
export interface GameStorage {
  read(chatId: string, space: string): GameData | null;
  write(chatId: string, space: string, data: GameData): Promise<void>;
}
export function emptyGameData(): GameData {
  return { version: 1, games: [] };
}

function nonempty(value: unknown): value is string {
  return typeof value === "string" && !!value.trim();
}
function validPerson(person: GamePerson) {
  return (
    nonempty(person?.id) &&
    nonempty(person.name) &&
    (person.avatar === undefined || isGalleryImageReference(person.avatar))
  );
}

function validateRecords(value: unknown): asserts value is GameData {
  const games = (value as GameData).games;
  if (!Array.isArray(games)) {
    throw new Error("读心术存档缺少对局列表");
  }
  const ids = new Set<string>();
  for (const [index, game] of games.entries()) {
    if (
      !nonempty(game?.id) ||
      ids.has(game.id) ||
      !Number.isSafeInteger(game.createdAt) ||
      (game.finishedAt !== undefined && (!game.result || !Number.isSafeInteger(game.finishedAt))) ||
      !categories.includes(game.category) ||
      !validPerson(game.player) ||
      !validPerson(game.partner) ||
      game.player.id === game.partner.id ||
      (game.secret !== undefined && (!nonempty(game.secret) || game.secret.length > 100)) ||
      !Array.isArray(game.events) ||
      (index > 0 && !game.result)
    ) {
      throw new Error("读心术对局资料无效");
    }
    // 早期预览将提示单列。读取副本时并入聊天，不改原存档。
    for (const event of game.events) {
      if ((event as { type: string })?.type === "hint") {
        event.type = "chat";
      }
    }
    validateTranscript(game);
    ids.add(game.id);
  }
}

export function readGameData(value: unknown): GameData {
  return migrateData<GameData>(value, { currentVersion: 1, steps: [], validate: validateRecords })
    .data;
}

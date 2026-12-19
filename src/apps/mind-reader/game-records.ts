import type { CharacterProfile } from "../data-source/public.ts";

export const categories = ["不限范围", "现实人物", "虚构人物", "我们的世界"] as const;
export type Category = (typeof categories)[number];
export type GamePerson = Pick<CharacterProfile, "id" | "name" | "avatar">;
export type PlayerEvent = { type: "chat" | "answer" | "verdict"; text: string };
export type PartnerEvent = {
  type: "say" | "expression" | "question" | "guess" | "requestHint";
  text: string;
};
export type GameEvent =
  | PlayerEvent
  | PartnerEvent
  | { type: "playerResign"; text?: never }
  | { type: "resign"; text?: never };

export function isPlayerEvent({ type }: GameEvent) {
  return type === "chat" || type === "answer" || type === "verdict" || type === "playerResign";
}

export type TurnTrigger = "start" | "resign" | "resume" | PlayerEvent["type"];
export const triggerLabels: Record<TurnTrigger, string> = {
  start: "游戏开始",
  answer: "回答问题",
  chat: "玩家发言",
  verdict: "判定猜测",
  resume: "继续游戏",
  resign: "玩家认输",
};
export interface Game {
  player: GamePerson;
  partner: GamePerson;
  createdAt: number;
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
  if (!player || !partner || player === partner || !categories.includes(category)) {
    throw new Error("请检查人物和范围");
  }
  return {
    category,
    player,
    partner,
    secret: secret?.trim() || undefined,
    createdAt: Date.now(),
    events: [],
  };
}

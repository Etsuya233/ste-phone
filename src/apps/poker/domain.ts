import type { CharacterProfile } from "../data-source/public.ts";
import type { gameModels } from "../game-center/public.ts";

/** 牌面即唯一实体 ID，普通牌如 ♦4、♠10，王用 小王、大王。座位从 0 起。 */
export type Card = string;
export type Wildcards = Record<string, Card>;

/** 合法出牌枚举与 Agent 查询共用的牌型和张数。比较顺序由房规决定。 */
export const handTypes = [
  { name: "单张", size: 1 },
  { name: "对子", size: 2 },
  { name: "三张", size: 3 },
  { name: "顺子", size: 5 },
  { name: "同花", size: 5 },
  { name: "三带二", size: 5 },
  { name: "炸弹", size: 4 },
  { name: "同花顺", size: 5 },
  { name: "王炸", size: 2 },
] as const;
export type HandType = (typeof handTypes)[number]["name"];

export interface Rules {
  clockwise: boolean;
  jokers: boolean;
  wild: boolean;
  rocketBeatsStraightFlush: boolean;
  bombBeatsSmall: boolean;
  straightFlushBeatsSmall: boolean;
  requireDiamondFour: boolean;
  flushSuitFirst: boolean;
  reentry: boolean;
}

export interface Play {
  cards: Card[];
  wildcards?: Wildcards;
  handType: HandType;
}
export type Action =
  | { type: "say"; text: string }
  | { type: "play_cards"; cards: Card[]; wildcards?: Wildcards }
  | { type: "skip_turn" };

export function localTime(timestamp = Date.now()) {
  return new Date(timestamp).toTimeString().slice(0, 8);
}

/** 只放全桌可见的事实。过牌清台也在同一条记录里完成。 */
export type TableEvent = { seq: number; seat: number; time: string } & (
  | { type: "say"; text: string }
  | ({ type: "play_cards"; remaining: number; next: number | null } & Play)
  | { type: "skip_turn"; next: number; cleared: boolean }
);
export interface Table {
  rules: Rules;
  hands: Card[][];
  /** 第一次机会为 0，此后沿用授予出牌权的事件编号。 */
  turnId: number;
  turn: number | null;
  winner: number | null;
  target: (Play & { seat: number }) | null;
  events: TableEvent[];
}

export interface Setup {
  ids: string[];
  human: number | null;
  rules: Rules;
}
export type Person = Pick<CharacterProfile, "id" | "name" | "avatar">;
export interface PokerGame {
  id: string;
  players: Person[];
  human: number | null;
  table: Table;
  mode: "running" | "paused" | "step" | "finished";
}
export interface SeatStatus {
  requests: number;
  queued: number;
  phase: "idle" | "thinking" | "paused" | "failed";
  error?: string;
}
export interface PokerSnapshot {
  models: ReturnType<typeof gameModels>;
  people: Person[];
  scopeKey?: string;
  loading: boolean;
  error?: string;
  game?: PokerGame;
  seats: (SeatStatus | null)[];
  launchKey: number;
}

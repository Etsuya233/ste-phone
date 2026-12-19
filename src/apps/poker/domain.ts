import type { CharacterProfile } from "../data-source/public.ts";
import type { gameModels } from "../game-center/public.ts";

/** 牌面即唯一实体 ID，普通牌如 ♦4、♠10，王用 小王、大王。座位从 0 起。 */
export type Card = string;
export type Wildcards = Record<string, Card>;
export type HandType =
  "单张" | "对子" | "三张" | "顺子" | "同花" | "三带二" | "炸弹" | "同花顺" | "王炸";
export interface Rules {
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

/** 只放全桌可见的事实。过牌清台也在同一条记录里完成。 */
export type TableEvent = { seq: number; seat: number } & (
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
  phase: "idle" | "thinking" | "paused" | "failed";
  error?: string;
}
export interface PokerSnapshot {
  models: ReturnType<typeof gameModels>;
  people: Person[];
  loading: boolean;
  error?: string;
  game?: PokerGame;
  seats: (SeatStatus | null)[];
  launchKey: number;
}

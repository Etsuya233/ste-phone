import type { AppId } from "../../core/launcher/catalog.ts";
import type { CharacterProfile } from "../data-source/public.ts";
import type { GameRun } from "./agent-activity.ts";

export type Contestant = Pick<CharacterProfile, "id" | "name" | "avatar">;

// 游戏拥有自己的存档和判胜规则。中心只读摘要，不接收题底、聊天或模型上下文。
export interface MatchSummary {
  id: string;
  createdAt: number;
  finishedAt?: number;
  player: Contestant;
  opponent: Contestant;
  detail: string;
  result?: "win" | "loss";
}

export interface GameOverview {
  scopeKey: string | null;
  loading: boolean;
  error: string | null;
  matches: readonly MatchSummary[];
  activity: readonly GameRun[];
}

export interface GameEntry {
  id: AppId;
  open(): void;
  subscribe(listener: () => void): () => void;
  getSnapshot(): GameOverview;
  launch(matchId?: string): void;
}

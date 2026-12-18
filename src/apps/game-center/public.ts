import type { AppId } from "../../core/launcher/catalog.ts";
import type { CharacterProfile } from "../data-source/public.ts";
import type { AgentActivity } from "../../core/ai/agent-activity.ts";
export { gameModels, type ModelSource } from "./game-models.ts";

export type Contestant = Pick<CharacterProfile, "id" | "name" | "avatar">;

// 游戏拥有存档和判胜规则。战绩摘要不含题底、聊天或模型上下文。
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
  /** 最近的对局排在前面，连胜和最近战绩依赖这个顺序。 */
  matches: readonly MatchSummary[];
}

export interface GameEntry {
  id: AppId;
  readonly activity: Pick<AgentActivity, "getSnapshot" | "subscribe">;
  open(): void;
  subscribe(listener: () => void): () => void;
  getSnapshot(): GameOverview;
  launch(matchId?: string): void;
}

import type { AppId } from "../../core/launcher/catalog.ts";
import type { AgentActivity } from "../../core/ai/agent-activity.ts";
export { gameModels, type ModelSource } from "./game-models.ts";

export interface GameEntry {
  readonly id: AppId;
  readonly activity: Pick<AgentActivity, "getSnapshot" | "subscribe">;
  /** 从游戏中心进入已有会话，不触发新的模型请求。 */
  launch(): void;
}

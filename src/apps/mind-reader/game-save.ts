import { withoutInitialSystemMessage, type Message } from "@earendil-works/pi-ai";
import type { Game } from "./game-records.ts";

export interface SavedConversation {
  binding: string;
  sessionId?: string;
  messages: Message[];
  queued: Message[];
}

export interface SavedGame {
  game: Game;
  conversation?: SavedConversation;
  paused: boolean;
}

/** 每个 ST 聊天和稳定资料空间只有一个槽位。写入和读取按调用顺序执行。 */
export interface GameStorage {
  load(key: string): Promise<SavedGame | undefined>;
  save(key: string, value: SavedGame | undefined): Promise<void>;
}

// 读心术按顺序执行工具。刷新可能落在同一批的两个结果之间，
// 已有结果保留，未完成的调用按 Pi 的中止格式封口，绝不补执行动作。
export function restoredMessages(saved: Message[]) {
  // 旧存档包含当时的提示词和工具声明，恢复时由当前版本重新提供。
  const messages = withoutInitialSystemMessage(saved);
  const index = messages.findLastIndex((m) => m.role === "assistant");
  const assistant = messages[index];
  if (assistant?.role !== "assistant") {
    return messages;
  }
  const calls = assistant.content.filter((part) => part.type === "toolCall");
  const completed = messages.length - index - 1;
  if (completed >= calls.length) {
    return messages;
  }
  const restored = messages.slice();
  for (const call of calls.slice(completed)) {
    restored.push({
      role: "toolResult",
      toolCallId: call.id,
      toolName: call.name,
      content: [{ type: "text", text: "Operation aborted" }],
      details: {},
      isError: true,
      timestamp: Date.now(),
    });
  }
  return restored;
}

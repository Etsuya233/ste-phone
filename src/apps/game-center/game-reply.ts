import type { Agent } from "@earendil-works/pi-agent-core";
import { isRetryableAssistantError, type Message } from "@earendil-works/pi-ai";
import { delay } from "../../core/ai/delay.ts";
import type { ModelSource } from "./game-models.ts";

// 截断的工具调用后可能还有 Pi 补的未执行结果。存档和继续时都只保留此前已生效的对话。
export function gameTranscript(messages: Message[]) {
  const index = messages.findLastIndex((m) => m.role === "assistant");
  const reply = messages[index];
  if (
    reply?.role === "assistant" &&
    (reply.stopReason === "error" ||
      reply.stopReason === "aborted" ||
      reply.stopReason === "length")
  ) {
    return { history: messages.slice(0, index), failure: reply };
  }
  return { history: messages };
}

/** 游戏使用玩家设置的固定间隔与连续失败次数。一次 continue 里成功的工具轮也会重置次数。 */
export async function continueGame(
  agent: Agent,
  preferences: ModelSource["modelPreference"],
  signal: AbortSignal,
) {
  let attempts = 0;
  const abort = () => agent.abort();
  signal.addEventListener("abort", abort, { once: true });
  try {
    while (!signal.aborted) {
      const start = agent.state.messages.length;
      await agent.continue();
      const messages = agent.state.messages;
      const { history, failure } = gameTranscript(messages);
      if (!failure) {
        return;
      }
      agent.state.messages = history;
      if (signal.aborted) {
        return;
      }
      if (history.slice(start).some((m) => m.role === "assistant")) {
        attempts = 0;
      }
      if (failure.stopReason === "length") {
        throw new Error("模型回复达到输出上限", { cause: failure });
      }
      const { retries, retrySeconds } = preferences.getAgentOptions();
      if (failure.content.length || attempts >= retries || !isRetryableAssistantError(failure)) {
        throw new Error(failure.errorMessage ?? "finish_reason: " + failure.stopReason, {
          cause: failure,
        });
      }
      attempts++;
      await delay(retrySeconds, signal);
    }
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

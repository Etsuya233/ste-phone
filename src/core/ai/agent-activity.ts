import type { Agent } from "@earendil-works/pi-agent-core";
import type { AssistantMessage, UserMessage } from "@earendil-works/pi-ai";
import type { AiConnection } from "./public.ts";

/** 只向记录页提供当前对话，页面可见时再观察 Pi 事件。 */
export interface AgentActivity {
  inputText(message: UserMessage): string;
  getSnapshot(): Pick<Agent, "state" | "subscribe" | "peekQueuedMessages"> | undefined;
  subscribe(listener: () => void): () => void;
}

export function requestError(reply: AssistantMessage, connection: AiConnection) {
  let message = reply.errorMessage || "finish_reason: " + reply.stopReason;
  for (const secret of [connection.apiKey, ...Object.values(connection.customHeaders)]) {
    if (secret) {
      message = message.replaceAll(secret, "***");
    }
  }
  return message;
}

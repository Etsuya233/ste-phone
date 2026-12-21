import type { Agent } from "@earendil-works/pi-agent-core";
import type { UserMessage } from "@earendil-works/pi-ai";

/** 只向记录页提供当前对话，页面可见时再观察 Pi 事件。 */
export interface AgentActivity {
  inputText(message: UserMessage): string;
  getSnapshot(): Pick<Agent, "state" | "subscribe" | "peekQueuedMessages"> | undefined;
  subscribe(listener: () => void): () => void;
}

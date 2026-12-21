import type { Agent, AgentEvent, FinishTurn } from "@earendil-works/pi-agent-core";
import type { UserMessage } from "@earendil-works/pi-ai";

// Pi 已将截断的工具标为未执行。停止本次循环，由应用决定下一步。
export const endOnInterruption: FinishTurn = ({ message }, signal) => {
  if (signal?.aborted || message.stopReason === "length") {
    return { action: "end" };
  }
};

/** 一条创作指令拥有本次订阅和取消信号，工具循环由 Pi 执行。 */
export async function promptAgent(
  agent: Agent,
  prompt: UserMessage,
  signal: AbortSignal,
  onEvent: (event: AgentEvent) => void,
) {
  signal.throwIfAborted();
  const abort = () => agent.abort();
  const unsubscribe = agent.subscribe((event) => {
    if (!signal.aborted) {
      onEvent(event);
    }
  });
  signal.addEventListener("abort", abort, { once: true });
  try {
    await agent.prompt(prompt);
    signal.throwIfAborted();
    return agent.state.messages.findLast((message) => message.role === "assistant");
  } finally {
    signal.removeEventListener("abort", abort);
    unsubscribe();
  }
}

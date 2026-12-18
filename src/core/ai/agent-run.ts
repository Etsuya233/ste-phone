import type { Agent, AgentEvent } from "@earendil-works/pi-agent-core";
import type { AssistantMessage, Model, UserMessage } from "@earendil-works/pi-ai";
import type { AgentActivity } from "./agent-activity.ts";

/** 连接仅声明模型 ID；容量和价格未知，实际预算由应用随请求提供。 */
export function createCompletionModel(id: string): Model<"openai-completions"> {
  return {
    id,
    name: id,
    api: "openai-completions",
    provider: "ste-phone",
    baseUrl: "/api/backends/chat-completions",
    reasoning: false,
    input: ["text"],
    contextWindow: 0,
    maxTokens: 0,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  };
}

export interface AgentRunResult {
  readonly reply: AssistantMessage | undefined;
  readonly timedOut: boolean;
}

/** 只管理一次运行的超时、取消和订阅；回复是否满足业务要求由应用判断。 */
export async function runAgent(
  agent: Agent,
  prompt: string | UserMessage,
  options: {
    signal: AbortSignal;
    timeoutMs?: number;
    activity?: AgentActivity;
    onEvent?(event: AgentEvent): void;
  },
): Promise<AgentRunResult> {
  options.signal.throwIfAborted();
  let timedOut = false;
  const abort = () => agent.abort();
  const unsubscribe = agent.subscribe((event) => {
    if (!options.signal.aborted) {
      options.activity?.observe(event, agent.state.tools);
      options.onEvent?.(event);
    }
  });
  options.signal.addEventListener("abort", abort, { once: true });
  const timer =
    options.timeoutMs === undefined
      ? undefined
      : setTimeout(() => {
          timedOut = true;
          agent.abort();
        }, options.timeoutMs);
  try {
    const input: UserMessage =
      typeof prompt === "string"
        ? { role: "user", content: [{ type: "text", text: prompt }], timestamp: Date.now() }
        : prompt;
    await agent.prompt(input);
    // 工具提交后直接结束时，最后一条消息是工具结果。
    const reply = agent.state.messages.findLast((message) => message.role === "assistant");
    return { reply, timedOut };
  } finally {
    clearTimeout(timer);
    options.signal.removeEventListener("abort", abort);
    unsubscribe();
  }
}

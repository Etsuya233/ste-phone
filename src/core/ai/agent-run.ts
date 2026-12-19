import type { Agent, AgentEvent } from "@earendil-works/pi-agent-core";
import type { AssistantMessage, Model, UserMessage } from "@earendil-works/pi-ai";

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

export interface AgentRequestOptions {
  /** @deprecated 仅供读取旧游戏设置。 */
  requestLimit: number | null;
  maxTokens: number | null;
  retries: number;
  retrySeconds: number;
}

interface RunOptions {
  signal: AbortSignal;
  timeoutMs?: number;
  onEvent?(event: AgentEvent): void | Promise<void>;
}

/** @deprecated 单次生成直接消费消息流，工具任务和持续对话直接使用 Pi Agent。 */
export async function runAgent(
  agent: Agent,
  prompt: string | UserMessage | undefined,
  options: RunOptions,
): Promise<AgentRunResult> {
  const { signal, timeoutMs } = options;
  signal.throwIfAborted();
  const controller = new AbortController();
  const cancellation = AbortSignal.any([signal, controller.signal]);
  const abort = () => agent.abort();
  const unsubscribe = agent.subscribe((event) => {
    if (!cancellation.aborted) {
      return options.onEvent?.(event);
    }
  });
  cancellation.addEventListener("abort", abort, { once: true });
  const timer =
    timeoutMs === undefined ? undefined : setTimeout(() => controller.abort(), timeoutMs);
  try {
    const input: UserMessage | undefined =
      typeof prompt === "string"
        ? { role: "user", content: [{ type: "text", text: prompt }], timestamp: Date.now() }
        : prompt;
    if (input) {
      await agent.prompt(input);
    } else {
      await agent.continue();
    }
    const reply = agent.state.messages.findLast((message) => message.role === "assistant");
    return { reply, timedOut: controller.signal.aborted };
  } finally {
    clearTimeout(timer);
    cancellation.removeEventListener("abort", abort);
    unsubscribe();
  }
}

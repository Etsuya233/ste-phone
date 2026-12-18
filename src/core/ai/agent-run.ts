import {
  runAgentLoop,
  convertToLlm,
  type Agent,
  type AgentEvent,
  type AgentMessage,
  type AgentTool,
} from "@earendil-works/pi-agent-core";
import type {
  Model,
  UserMessage,
  Message,
  AssistantMessage,
  ToolResultMessage,
} from "@earendil-works/pi-ai";

import { agentStream, type AgentRequestOptions } from "./agent-stream.ts";
import type { AiConnection, StreamFn } from "./public.ts";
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
  readonly reply: AgentMessage | undefined;
  readonly timedOut: boolean;
}

/** 只管理一次运行的超时、取消和订阅；回复是否满足业务要求由应用判断。 */
export async function runAgent(
  agent: Agent,
  prompt: string | UserMessage,
  options: {
    signal: AbortSignal;
    timeoutMs?: number;
    onEvent(event: AgentEvent): void;
  },
): Promise<AgentRunResult> {
  options.signal.throwIfAborted();
  let timedOut = false;
  const abort = () => agent.abort();
  const unsubscribe = agent.subscribe(options.onEvent);
  options.signal.addEventListener("abort", abort, { once: true });
  const timer =
    options.timeoutMs === undefined
      ? undefined
      : setTimeout(() => {
          timedOut = true;
          agent.abort();
        }, options.timeoutMs);
  try {
    const message: UserMessage =
      typeof prompt === "string"
        ? { role: "user", content: [{ type: "text", text: prompt }], timestamp: Date.now() }
        : prompt;
    await agent.prompt(message);
    return { reply: agent.state.messages.at(-1), timedOut };
  } finally {
    clearTimeout(timer);
    options.signal.removeEventListener("abort", abort);
    unsubscribe();
  }
}

// 由 Pi 原生循环执行工具。shouldStopAfterTurn 允许业务在一批工具全部执行后结束，
// 包括同一条回复里既有查询、又有最终提交的情况。
export async function runToolAgent(run: {
  connection: AiConnection & { name: string; model: string };
  send: StreamFn;
  options: AgentRequestOptions;
  input: UserMessage;
  messages: Message[];
  systemPrompt: string;
  tools: AgentTool[];
  signal: AbortSignal;
  activity?: AgentActivity;
  onTurn?(reply: AssistantMessage, results: ToolResultMessage[]): void;
  shouldStopAfterTurn?(): boolean;
}) {
  const { input, messages, systemPrompt, tools, connection, signal, activity } = run;
  signal.throwIfAborted();
  await runAgentLoop(
    [input],
    { systemPrompt, messages, tools },
    {
      model: createCompletionModel(connection.model),
      convertToLlm,
      toolExecution: "sequential",
      shouldStopAfterTurn: run.shouldStopAfterTurn,
    },
    (event) => {
      if (signal.aborted) {
        return;
      }
      activity?.observe(event, tools);
      if (event.type === "turn_end" && event.message.role === "assistant") {
        run.onTurn?.(event.message, event.toolResults);
      }
    },
    signal,
    agentStream(run.send, connection, run.options, signal, activity),
  );
  signal.throwIfAborted();
}

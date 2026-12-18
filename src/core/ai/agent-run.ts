import type { Agent, AgentEvent } from "@earendil-works/pi-agent-core";
import type { AssistantMessage, Model, UserMessage } from "@earendil-works/pi-ai";
import type { AgentActivity } from "./agent-activity.ts";
import type { AiConnection } from "./public.ts";
import { delay } from "./delay.ts";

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
  requestLimit: number | null;
  maxTokens: number | null;
  retries: number;
  retrySeconds: number;
}

type RequestSettings = AgentRequestOptions & { connection: AiConnection & { name: string } };

interface RunOptions {
  signal: AbortSignal;
  timeoutMs?: number;
  activity?: AgentActivity;
  onEvent?(event: AgentEvent): void | Promise<void>;
  /** 仅对显式选择整次重试的应用接管请求。其余应用沿用原传输策略。 */
  requests?: RequestSettings;
}

export async function runAgent(
  agent: Agent,
  prompt: string | UserMessage | undefined,
  options: RunOptions,
): Promise<AgentRunResult> {
  const { signal, activity, requests, timeoutMs } = options;
  signal.throwIfAborted();
  const controller = new AbortController();
  const cancellation = AbortSignal.any([signal, controller.signal]);
  const abort = () => agent.abort();
  const unsubscribe = agent.subscribe((event) => {
    if (!cancellation.aborted) {
      activity?.observe(event, agent.state.tools, requests?.connection);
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
    const start = () => (input ? agent.prompt(input) : agent.continue());
    const failure = requests
      ? await runWithRetries(agent, start, requests, cancellation, activity)
      : await start();
    // 失败回复已经移出模型历史。正常结束时最后一条消息也可能是工具结果。
    const reply =
      failure ?? agent.state.messages.findLast((message) => message.role === "assistant");
    return { reply, timedOut: controller.signal.aborted };
  } finally {
    clearTimeout(timer);
    cancellation.removeEventListener("abort", abort);
    unsubscribe();
  }
}

async function runWithRetries(
  agent: Agent,
  start: () => Promise<void>,
  settings: RequestSettings,
  signal: AbortSignal,
  activity?: AgentActivity,
) {
  const { connection, maxTokens, requestLimit, retries, retrySeconds } = settings;
  const send = agent.streamFunction;
  const finish = agent.finishTurn;
  let requests = 0;
  let attempt = 0;
  let requestStart = 0;
  let failed: AssistantMessage | undefined;

  agent.streamFunction = (model, context, options) => {
    signal.throwIfAborted();
    if (attempt === 0) {
      requests++;
    }
    if (requestLimit !== null && requests > requestLimit) {
      throw new Error("本轮模型请求达到上限");
    }
    // 此时玩家输入和上批工具结果已进入 Pi 消息，回退不能越过这里。
    requestStart = agent.state.messages.length;
    activity?.request(connection.name, model.id, context, maxTokens, attempt);
    return send(model, context, { ...options, maxRetries: 0, maxTokens: maxTokens ?? undefined });
  };
  agent.finishTurn = (turn, turnSignal) => {
    const { message } = turn;
    if (message.stopReason !== "stop" && message.stopReason !== "toolUse") {
      failed = message;
      return { action: "end" };
    }
    attempt = 0;
    return signal.aborted ? { action: "end" } : finish?.(turn, turnSignal);
  };
  try {
    await start();
    while (failed) {
      const reply: AssistantMessage = failed;
      failed = undefined;
      // length 可能跟着 Pi 生成的未执行工具结果。整次移除后才能从同一输入继续。
      agent.state.messages = agent.state.messages.slice(0, requestStart);
      if (signal.aborted || reply.stopReason === "aborted" || attempt >= retries) {
        return reply;
      }
      attempt++;
      await delay(retrySeconds, signal);
      signal.throwIfAborted();
      await agent.continue();
    }
    return takeLocalFailure(agent);
  } finally {
    agent.streamFunction = send;
    agent.finishTurn = finish;
  }
}

/** 本地异常（例如请求上限）被 Pi 转成末尾错误消息，不经过 finishTurn。
 * 让调用方拿到原因，保留继续运行所需的上一条输入，不自动重试。 */
function takeLocalFailure(agent: Agent) {
  const last = agent.state.messages.at(-1);
  if (
    last?.role === "assistant" &&
    (last.stopReason === "error" || last.stopReason === "aborted")
  ) {
    agent.state.messages = agent.state.messages.slice(0, -1);
    return last;
  }
}

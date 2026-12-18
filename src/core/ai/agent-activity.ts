import type { AgentEvent, AgentTool } from "@earendil-works/pi-agent-core";
import {
  getCurrentSystemPrompt,
  getCurrentTools,
  withoutInitialSystemMessage,
  type AssistantMessage,
  type TranscriptContext,
  type Usage,
} from "@earendil-works/pi-ai";
import type { AiConnection } from "./public.ts";

export function requestError(reply: AssistantMessage, connection: AiConnection) {
  let message = reply.errorMessage || "finish_reason: " + reply.stopReason;
  for (const secret of [connection.apiKey, ...Object.values(connection.customHeaders)]) {
    if (secret) {
      message = message.replaceAll(secret, "***");
    }
  }
  return message;
}

type TraceBlock =
  | AssistantMessage["content"][number]
  | {
      type: "toolCall";
      id: string;
      name: string;
      arguments: string;
    };

type Status = "running" | "completed" | "cancelled" | "failed";
interface Timing {
  startedAt: number;
  endedAt?: number;
  status: Status;
}
export type AgentStep = Timing & { id: string; label: string } & (
    | {
        kind: "request";
        connectionName: string;
        model: string;
        input: unknown;
        tokens?: number;
        usage?: Usage;
        stopReason?: string;
        error?: string;
        content: TraceBlock[];
      }
    | { kind: "tool"; toolCallId: string; name: string; input: unknown; output?: string }
    | { kind: "event"; text?: string }
  );
export interface AgentTrace extends Timing {
  id: number;
  trigger: string;
  error?: string;
  steps: readonly AgentStep[];
}

/** 每个会话独立持有调试记录。流式更新只通知记录页。 */
export class AgentActivity {
  #runs: AgentTrace[] = [];
  #sequence = 0;
  #rawArguments: string[] = [];
  readonly #listeners = new Set<() => void>();
  getSnapshot = (): readonly AgentTrace[] => this.#runs;
  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
  #publish() {
    for (const listener of this.#listeners) {
      listener();
    }
  }
  clear() {
    this.#rawArguments = [];
    this.#runs = [];
    this.#publish();
  }
  start(trigger: string, signal: AbortSignal) {
    const run: AgentTrace = {
      id: ++this.#sequence,
      trigger,
      startedAt: Date.now(),
      status: "running",
      steps: [],
    };
    this.#runs = [...this.#runs, run];
    signal.addEventListener(
      "abort",
      () => {
        if (this.#runs.at(-1)?.id === run.id) {
          this.finish("cancelled");
        }
      },
      { once: true },
    );
    this.#publish();
  }
  finish(status: Exclude<Status, "running">, error?: string) {
    const endedAt = Date.now();
    this.#update((run) => ({
      ...run,
      status,
      endedAt,
      error,
      steps: run.steps.map((step) =>
        step.status === "running" ? { ...step, status, endedAt } : step,
      ),
    }));
  }
  request(
    connectionName: string,
    model: string,
    context: TranscriptContext,
    maxTokens: number | null,
    attempt: number,
  ) {
    this.#rawArguments = [];
    this.#append({
      kind: "request",
      connectionName,
      model,
      // 只记录发给模型的消息和工具定义，不保存连接凭据、请求头或工具执行函数。
      input: {
        model,
        maxTokens: maxTokens ?? undefined,
        systemPrompt: getCurrentSystemPrompt(context.messages),
        messages: withoutInitialSystemMessage(context.messages).map((m) =>
          m.role === "toolResult"
            ? { role: m.role, content: m.content, toolCallId: m.toolCallId, toolName: m.toolName }
            : { role: m.role, content: m.content },
        ),
        tools: getCurrentTools(context.messages),
      },
      content: [],
      label: attempt ? "第 " + attempt + " 次重试" : "模型请求",
      status: "running",
      startedAt: Date.now(),
    });
  }
  #partial(message: AssistantMessage) {
    // Pi 持续修改 partial，复制当前文字块以便 React 按快照显示。
    this.#update((run) => {
      const step = run.steps.at(-1);
      if (step?.kind !== "request" || step.status !== "running") {
        return run;
      }
      return {
        ...run,
        steps: run.steps.with(-1, {
          ...step,
          content: message.content.map((block) => ({ ...block })),
        }),
      };
    });
  }
  #response(reply: AssistantMessage, error?: string) {
    const usage = reply.usage;
    const tokens =
      usage.totalTokens || usage.input + usage.output + usage.cacheRead + usage.cacheWrite;
    this.#update((run) => {
      const step = run.steps.at(-1);
      if (step?.kind !== "request" || step.status !== "running") {
        return run;
      }
      // Pi 可能补全未结束的 JSON。失败时只在记录中还原模型发来的参数原文。
      const blocks = reply.content.length ? reply.content : step.content;
      const content = blocks.map((block, index) => {
        const raw = error ? this.#rawArguments[index] : undefined;
        return block.type === "toolCall" && raw !== undefined
          ? { ...block, arguments: raw }
          : block;
      });
      return {
        ...run,
        steps: run.steps.with(-1, {
          ...step,
          content,
          stopReason: reply.rawStopReason ?? reply.stopReason,
          tokens: tokens || undefined,
          usage: tokens ? usage : undefined,
          error,
          status: error === undefined ? "completed" : "failed",
          endedAt: Date.now(),
        }),
      };
    });
  }
  event(label: string, text?: string) {
    const now = Date.now();
    this.#append({
      kind: "event",
      label,
      text,
      status: "completed",
      startedAt: now,
      endedAt: now,
    });
  }
  observe(event: AgentEvent, tools: AgentTool[], connection?: AiConnection) {
    if (event.type === "message_update") {
      const part = event.assistantMessageEvent;
      if (part.type === "toolcall_delta") {
        const i = part.contentIndex;
        this.#rawArguments[i] = (this.#rawArguments[i] ?? "") + part.delta;
      } else if (part.type === "thinking_delta" || part.type === "text_delta") {
        this.#partial(part.partial);
      }
    }
    if (event.type === "message_end" && event.message.role === "assistant" && connection) {
      const reply = event.message;
      const ok = reply.stopReason === "stop" || reply.stopReason === "toolUse";
      this.#response(reply, ok ? undefined : requestError(reply, connection));
    }
    if (event.type === "tool_execution_start") {
      const name = event.toolName;
      const label = tools.find((tool) => tool.name === name)?.label ?? name;
      this.#append({
        kind: "tool",
        toolCallId: event.toolCallId,
        name,
        label,
        input: event.args,
        status: "running",
        startedAt: Date.now(),
      });
    }
    if (event.type === "tool_execution_end") {
      const details = event.result.details;
      const failed = event.isError || details?.ok === false;
      const output =
        !event.isError && details
          ? JSON.stringify(details, null, 2)
          : event.result.content.map((part: { text?: string }) => part.text).join("\n");
      this.#update((run) => {
        const index = run.steps.findLastIndex(
          (item) =>
            item.kind === "tool" &&
            item.status === "running" &&
            item.toolCallId === event.toolCallId,
        );
        const step = run.steps[index];
        if (step?.kind !== "tool") {
          return run;
        }
        return {
          ...run,
          steps: run.steps.with(index, {
            ...step,
            output,
            status: failed ? "failed" : "completed",
            endedAt: Date.now(),
          }),
        };
      });
    }
  }
  #append(step: NewStep<AgentStep>) {
    this.#update((run) => ({
      ...run,
      steps: [...run.steps, { ...step, id: run.id + "-" + run.steps.length }],
    }));
  }
  #update(change: (run: AgentTrace) => AgentTrace) {
    const current = this.#runs.at(-1);
    if (current?.status !== "running") {
      return;
    }
    this.#runs = [...this.#runs.slice(0, -1), change(current)];
    this.#publish();
  }
}
type NewStep<S> = S extends AgentStep ? Omit<S, "id"> : never;

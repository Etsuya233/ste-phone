import type { AgentEvent, AgentTool } from "@earendil-works/pi-agent-core";
import {
  getCurrentSystemPrompt,
  getCurrentTools,
  withoutInitialSystemMessage,
  type AssistantMessage,
  type TranscriptContext,
  type Usage,
} from "@earendil-works/pi-ai";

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
    | { kind: "tool"; name: string; input: unknown; output?: string }
    | { kind: "event"; text?: string }
  );
export interface AgentTrace extends Timing {
  id: number;
  subjectId: string;
  trigger: string;
  error?: string;
  steps: readonly AgentStep[];
}

/** 每个会话独立持有调试记录。流式更新只通知记录页。 */
export class AgentActivity {
  #runs: AgentTrace[] = [];
  #sequence = 0;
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
    this.#runs = [];
    this.#publish();
  }
  start(subjectId: string, trigger: string, signal: AbortSignal) {
    const run: AgentTrace = {
      id: ++this.#sequence,
      subjectId,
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
  partial(message: AssistantMessage) {
    // Pi 持续修改 partial，复制当前文字块以便 React 按快照显示。
    this.#update((run) => {
      const step = run.steps.at(-1);
      if (step?.kind !== "request") {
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
  response(reply?: AssistantMessage, error?: string, rawArguments?: string[]) {
    const usage = reply?.usage;
    const tokens =
      usage &&
      (usage.totalTokens || usage.input + usage.output + usage.cacheRead + usage.cacheWrite);
    this.#update((run) => {
      const step = run.steps.at(-1);
      if (step?.kind !== "request") {
        return run;
      }
      // Pi 可能补全未结束的 JSON。失败时只在记录中还原模型发来的参数原文。
      const blocks = reply?.content.length ? reply.content : step.content;
      const content = blocks.map((block, index) => {
        const raw = rawArguments?.[index];
        return block.type === "toolCall" && raw !== undefined
          ? { ...block, arguments: raw }
          : block;
      });
      return {
        ...run,
        steps: run.steps.with(-1, {
          ...step,
          content,
          stopReason: reply?.rawStopReason ?? reply?.stopReason,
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
  observe(event: AgentEvent, tools: AgentTool[]) {
    if (event.type === "tool_execution_start") {
      const name = event.toolName;
      const label = tools.find((tool) => tool.name === name)?.label ?? name;
      this.#append({
        kind: "tool",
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
        const step = run.steps.at(-1);
        if (step?.kind !== "tool") {
          return run;
        }
        return {
          ...run,
          steps: run.steps.with(-1, {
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

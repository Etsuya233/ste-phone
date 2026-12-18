import type { AgentEvent, AgentTool } from "@earendil-works/pi-agent-core";
import type { TurnTrigger } from "./game-records.ts";

type Status = "running" | "completed" | "cancelled" | "failed";
interface Timing {
  startedAt: number;
  endedAt?: number;
  status: Status;
}
export type GameStep = Timing & { id: string; label: string } & (
    | { kind: "request"; connectionName: string; model: string; tokens?: number }
    | { kind: "tool"; name: string; input: unknown; output?: string }
    | { kind: "action"; text?: string }
  );
export interface GameRun extends Timing {
  id: number;
  gameId: string;
  trigger: TurnTrigger;
  error?: string;
  steps: readonly GameStep[];
}

/** 活动只在当前对局内存中展示。模型文本可能包含尚未执行的动作，只有已提交的动作可见。 */
export class GameActivity {
  readonly #publish: (runs: readonly GameRun[]) => void;
  #runs: GameRun[] = [];
  #sequence = 0;

  constructor(publish: (runs: readonly GameRun[]) => void) {
    this.#publish = publish;
  }
  clear() {
    this.#runs = [];
    this.#publish([]);
  }
  start(gameId: string, trigger: TurnTrigger, signal: AbortSignal) {
    const run: GameRun = {
      id: ++this.#sequence,
      gameId,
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
    this.#publish(this.#runs);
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
  request(connectionName: string, model: string) {
    this.#append({
      kind: "request",
      connectionName,
      model,
      label: "模型请求",
      status: "running",
      startedAt: Date.now(),
    });
  }
  action(label: string, text?: string) {
    const now = Date.now();
    this.#append({
      kind: "action",
      label,
      text,
      status: "completed",
      startedAt: now,
      endedAt: now,
    });
  }
  observe(event: AgentEvent, tools: AgentTool[]) {
    if (event.type === "message_end" && event.message.role === "assistant") {
      const { usage, stopReason } = event.message;
      const tokens =
        usage.totalTokens || usage.input + usage.output + usage.cacheRead + usage.cacheWrite;
      this.#complete("request", stopReason !== "stop" && stopReason !== "toolUse", {
        tokens: tokens || undefined,
      });
    }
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
      const output = details
        ? JSON.stringify(details, null, 2)
        : event.result.content.map((part: { text?: string }) => part.text).join("\n");
      this.#complete("tool", failed, { output });
    }
  }
  // Pi 使用串行工具执行，同一时刻最多有一个执行中的步骤。
  #complete(
    kind: "tool" | "request",
    failed: boolean,
    fields: { output?: string; tokens?: number },
  ) {
    this.#update((run) => ({
      ...run,
      steps: run.steps.map((step) =>
        step.kind === kind && step.status === "running"
          ? { ...step, ...fields, status: failed ? "failed" : "completed", endedAt: Date.now() }
          : step,
      ),
    }));
  }
  #append(step: NewStep<GameStep>) {
    this.#update((run) => ({
      ...run,
      steps: [...run.steps, { ...step, id: run.id + "-" + run.steps.length }],
    }));
  }
  #update(change: (run: GameRun) => GameRun) {
    const current = this.#runs.at(-1);
    if (current?.status !== "running") {
      return;
    }
    this.#runs = [...this.#runs.slice(0, -1), change(current)];
    this.#publish(this.#runs);
  }
}
type NewStep<S> = S extends GameStep ? Omit<S, "id"> : never;

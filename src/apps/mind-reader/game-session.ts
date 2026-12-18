import { delay } from "../../core/ai/delay.ts";
import { AgentActivity } from "../../core/ai/agent-activity.ts";
import { triggerLabels, type TurnTrigger } from "./game-records.ts";
import { moveLabels, type Move, type ActionPlan } from "./mind-reader.ts";

type Playback = ActionPlan & { stopAfterSave?: boolean };
type SessionPhase = "thinking" | "playing" | "idle";
export interface Retry {
  kind: "model" | "save";
  run: () => void;
}
interface SessionDriver {
  decide(trigger: TurnTrigger, signal: AbortSignal): Promise<ActionPlan>;
  commit(batch: Move[]): Promise<void>;
  status(phase: SessionPhase, wakeScheduled: boolean): void;
  paused(): void;
  failed(error: unknown, retry: Retry): void;
}

/** 输入先由游戏记录，再以最新状态发起决策。被打断的动作从不进入下一次决策。
 * 驱动在提交期间锁定写操作，切换聊天时仍由原存档完成已开始的写入。 */
export class GameSession {
  readonly activity = new AgentActivity();
  readonly #driver: SessionDriver;
  #run?: AbortController;
  #pending?: Playback;
  #timer?: ReturnType<typeof setTimeout>;

  constructor(driver: SessionDriver) {
    this.#driver = driver;
  }

  pause() {
    if (this.#pending) {
      // 写入中或等待重试时，只允许这批动作落盘。由写入结果决定暂停、终局或重试。
      this.#pending.stopAfterSave = true;
      return;
    }
    this.cancel();
    this.#driver.paused();
  }

  cancel() {
    this.#pending = undefined;
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#run?.abort();
    this.#run = undefined;
  }

  async dispatch(trigger: TurnTrigger, gameId: string, remaining?: Playback) {
    this.cancel();
    const run = new AbortController();
    this.#run = run;
    const { signal } = run;
    this.#driver.status(remaining ? "playing" : "thinking", false);
    try {
      // 连续聊天合并成一次请求。较早的消息已经进入存档。
      if (!remaining && trigger === "chat") {
        await delay(0.35, signal);
      }
      signal.throwIfAborted();
      this.activity.start(gameId, remaining ? "重试保存" : triggerLabels[trigger], signal);
      remaining ??= await this.#driver.decide(trigger, signal);
      signal.throwIfAborted();
      await this.#play(remaining, signal);
      signal.throwIfAborted();
      this.#run = undefined;
      // 同一轮至多主动提醒一次，空闲不能使模型自我唤醒成无限循环。
      const wake = trigger !== "idle" ? remaining.wakeAfter : undefined;
      if (wake !== undefined) {
        this.#timer = setTimeout(() => void this.dispatch("idle", gameId), wake * 1000);
      }
      this.activity.finish("completed");
      this.#driver.status("idle", wake !== undefined);
    } catch (error) {
      if (signal.aborted) {
        return;
      }
      this.#run = undefined;
      this.activity.finish("failed", error instanceof Error ? error.message : String(error));
      this.#driver.failed(error, {
        kind: remaining ? "save" : "model",
        run: () => void this.dispatch(trigger, gameId, remaining),
      });
    }
  }

  async #play(plan: Playback, signal: AbortSignal) {
    // 保存成功才移出计划，重试只执行未提交的部分。
    while (plan.actions.length) {
      signal.throwIfAborted();
      const first = plan.actions[0]!;
      if (first.type === "wait") {
        this.#driver.status("playing", false);
        await delay(first.seconds, signal);
        plan.actions.shift();
        continue;
      }
      const batch: Move[] = [];
      for (const action of plan.actions) {
        if (action.type === "wait") {
          break;
        }
        batch.push(action);
      }
      this.#pending = plan;
      await this.#driver.commit(batch);
      signal.throwIfAborted();
      this.#pending = undefined;
      for (const move of batch) {
        this.activity.event(moveLabels[move.type], move.type === "resign" ? undefined : move.text);
      }
      if (plan.stopAfterSave) {
        this.pause();
        return;
      }
      plan.actions.splice(0, batch.length);
    }
  }
}

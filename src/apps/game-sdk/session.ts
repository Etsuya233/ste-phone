export type ActionPlan<Action> = {
  actions: (Action | { type: "wait"; seconds: number })[];
  wakeAfter?: number;
};
export type SessionTrigger<Input extends string> = "start" | "idle" | "resume" | "chat" | Input;
type SessionPhase = "thinking" | "playing" | "idle";

interface SessionDriver<Action, Input extends string> {
  started?(trigger: SessionTrigger<Input>, signal: AbortSignal): void;
  decide(trigger: SessionTrigger<Input>, signal: AbortSignal): Promise<ActionPlan<Action>>;
  commit(batch: Action[]): Promise<void>;
  status(phase: SessionPhase, wakeScheduled: boolean): void;
  failed(error: unknown, retry: () => void): void;
}

export function delay(seconds: number, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", cancel);
      resolve();
    }, seconds * 1000);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener("abort", cancel, { once: true });
  });
}

/** 输入先由游戏记录，再以最新状态发起决策。被打断的动作从不进入下一次决策。
 * 驱动在提交期间锁定写操作，切换聊天时仍由原存档完成已开始的写入。 */
export class GameSession<Action extends { type: string }, Input extends string = never> {
  readonly #driver: SessionDriver<Action, Input>;
  #run?: AbortController;
  #timer?: ReturnType<typeof setTimeout>;

  constructor(driver: SessionDriver<Action, Input>) {
    this.#driver = driver;
  }

  cancel() {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#run?.abort();
    this.#run = undefined;
  }

  async dispatch(trigger: SessionTrigger<Input>, remaining?: ActionPlan<Action>) {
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
      this.#driver.started?.(trigger, signal);
      remaining ??= await this.#driver.decide(trigger, signal);
      signal.throwIfAborted();
      await this.#play(remaining, signal);
      signal.throwIfAborted();
      this.#run = undefined;
      // 同一轮至多主动提醒一次，空闲不能使模型自我唤醒成无限循环。
      const wake = trigger !== "idle" ? remaining.wakeAfter : undefined;
      if (wake !== undefined) {
        this.#timer = setTimeout(() => void this.dispatch("idle"), wake * 1000);
      }
      this.#driver.status("idle", wake !== undefined);
    } catch (error) {
      if (signal.aborted) {
        return;
      }
      this.#run = undefined;
      this.#driver.failed(error, () => void this.dispatch(trigger, remaining));
    }
  }

  async #play(plan: ActionPlan<Action>, signal: AbortSignal) {
    // 用等待动作切分保存批次。提交成功才移出计划，重试保存不会重播台词或再次计费。
    while (plan.actions.length) {
      signal.throwIfAborted();
      const action = plan.actions[0]!;
      if (action.type === "wait") {
        if (!("seconds" in action) || !Number.isFinite(action.seconds) || action.seconds <= 0) {
          throw new Error("等待动作必须指定正数秒");
        }
        this.#driver.status("playing", false);
        await delay(action.seconds, signal);
        plan.actions.shift();
      } else {
        const nextWait = plan.actions.findIndex((a) => a.type === "wait");
        const end = nextWait === -1 ? plan.actions.length : nextWait;
        await this.#driver.commit(plan.actions.slice(0, end) as Action[]);
        plan.actions.splice(0, end);
      }
    }
  }
}

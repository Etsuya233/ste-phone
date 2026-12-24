import { Agent, type FinishTurn } from "@earendil-works/pi-agent-core";
import { contentText, uuidv7, type ToolResultMessage } from "@earendil-works/pi-ai";
import { createCompletionModel } from "../../../core/ai/model.ts";
import type { AiTransport, StreamFn } from "../../../core/ai/public.ts";
import { continueGame, type ModelSource } from "../../game-center/public.ts";
import type { Action, PokerGame, SeatStatus, TableEvent } from "../domain.ts";
import { input, instructions, opening, seenTurn, timedToolError } from "./protocol.ts";
import { gameTools } from "./tools.ts";

interface SeatOwner extends ModelSource {
  transport: AiTransport;
  game(): PokerGame;
  submit(action: Action, turnId: number): TableEvent;
  changed(session: SeatSession): void;
}

interface Model {
  id: string;
  model: string;
}

/** 同一座位始终由旧运行完成 Pi 收尾和清理，停止期间还可以继续接收其他人的消息。 */
export class SeatSession {
  readonly #owner: SeatOwner;
  readonly #seat: number;
  readonly #profile: string;
  readonly #requests = new Set<string>();
  #agent: Agent;
  #run?: AbortController;
  #blocked?: { phase: "paused" } | { phase: "failed"; error: string };
  #rebuild = false;
  // 队列只管尚未送达的消息。已进历史的输入或查询仍可能欠一次模型回应。
  #unanswered = true;
  #turnId = -1;

  constructor(owner: SeatOwner, seat: number, profile: string, game: PokerGame, model: Model) {
    this.#owner = owner;
    this.#seat = seat;
    this.#profile = profile;
    this.#agent = this.#createAgent(game, model);
  }

  get agent() {
    return this.#agent;
  }

  get blocked() {
    return !!this.#blocked;
  }

  status(active: boolean): SeatStatus {
    const thinking = active && (!!this.#run || this.#needsResponse());
    return {
      requests: this.#requests.size,
      // 投递、发起请求和运行收尾都会刷新座位状态，列表只需数量，无需监听每席的流式输出。
      queued: this.#agent.peekQueuedMessages().length,
      ...(this.#blocked ?? { phase: thinking ? "thinking" : "idle" }),
    };
  }

  #needsResponse() {
    return (
      this.#unanswered ||
      this.#agent.hasQueuedMessages() ||
      this.#owner.game().table.turn === this.#seat
    );
  }

  cancel(rebuild = false) {
    this.#rebuild ||= rebuild;
    this.#run?.abort();
    this.#agent.abort();
  }

  stop() {
    if (!this.#blocked) {
      this.#blocked = { phase: "paused" };
      this.cancel();
    }
  }

  retry() {
    this.#blocked = undefined;
  }

  // 切模型时旧运行可能刚取走消息，还没写入历史。等它退出才决定哪些席欠回应。
  sync(game: PokerGame, model: Model) {
    if (this.#rebuild && !this.#run) {
      this.#unanswered = this.#needsResponse();
      this.#agent = this.#createAgent(game, model);
      this.#rebuild = false;
    }
  }

  wake() {
    if (this.#run || this.#blocked || !this.#needsResponse()) {
      return;
    }
    if (!this.#unanswered && !this.#agent.hasQueuedMessages()) {
      const { turnId } = this.#owner.game().table;
      this.#agent.steer(input({ type: "reminder", turn: this.#seat, turnId }));
    }
    this.#run = new AbortController();
    void this.#reply(this.#run.signal);
  }

  #createAgent(game: PokerGame, selected: Model) {
    const owner = this.#owner;
    const tools = gameTools(
      this.#seat,
      () => owner.game().table,
      (action) => {
        this.#run!.signal.throwIfAborted();
        return owner.submit(action, this.#turnId);
      },
    );
    return new Agent({
      sessionId: uuidv7(),
      initialState: {
        model: createCompletionModel(selected.model),
        systemPrompt: instructions,
        messages: [opening(game, this.#seat, this.#profile)],
        tools,
      },
      toolExecution: "sequential",
      steeringMode: "all",
      streamFn: this.#stream(selected.id),
      finishTurn: this.#finish,
    });
  }

  #stream(connectionId: string): StreamFn {
    return (model, context, options) => {
      // Pi 即使在出队途中被取消，也可能到达这里。已入历史的输入直接续答。
      this.#unanswered = true;
      options?.signal?.throwIfAborted();
      this.#turnId = seenTurn(context.messages, this.#seat);
      const connection = this.#owner.connections.getConnection(connectionId);
      const send = this.#owner.transport.createStream(connection, {
        app: "poker",
        operation: "锄大地",
        seat: this.#seat,
        onRequest: (id) => {
          this.#requests.add(id);
          this.#owner.changed(this);
        },
      });
      const { maxTokens } = this.#owner.modelPreference.getAgentOptions();
      return send(
        model,
        { ...context, messages: context.messages.map(timedToolError) },
        {
          ...options,
          maxTokens: maxTokens ?? undefined,
          maxRetries: 0,
        },
      );
    };
  }

  #finish: FinishTurn = ({ message, toolResults }, signal) => {
    if (
      message.stopReason === "error" ||
      message.stopReason === "aborted" ||
      message.stopReason === "length"
    ) {
      return { action: "end" };
    }
    this.#unanswered = needsToolResponse(toolResults, !!signal?.aborted);
    if (signal?.aborted) {
      return { action: "end" };
    }
    if (!this.#unanswered && !this.#agent.hasQueuedMessages()) {
      // 正文仅表示沉默。轮到本席却只说话时，退出后由 wake 投递私有提醒。
      return { action: "end" };
    }
  };

  async #reply(signal: AbortSignal) {
    try {
      await continueGame(this.#agent, this.#owner.modelPreference, signal);
    } catch (error) {
      if (!signal.aborted) {
        const reason = error instanceof Error ? error.message : String(error);
        this.#blocked = { phase: "failed", error: reason };
      }
    } finally {
      this.#run = undefined;
      this.#owner.changed(this);
    }
  }
}

// 已成功出牌后，同批较早的建议和出牌错误失效。发言既不消费建议也不免除纠错。
function needsToolResponse(results: ToolResultMessage[], aborted: boolean) {
  const done = aborted
    ? results.filter((r) => !r.isError || contentText(r.content) !== "Operation aborted")
    : results;
  if (results.length && !done.length) {
    return true;
  }
  const move = done.findLastIndex(
    (r) => !r.isError && (r.toolName === "play_cards" || r.toolName === "skip_turn"),
  );
  return done.some((r, i) => {
    if (r.toolName === "say") {
      return r.isError;
    }
    return (
      i > move &&
      (r.isError || r.toolName === "get_game_state" || r.toolName === "list_legal_plays")
    );
  });
}

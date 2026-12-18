import type {
  AssistantMessage,
  ToolResultMessage,
  UserMessage,
  Message,
} from "@earendil-works/pi-ai";
import type { ModelConnectionSnapshot } from "../settings/public.ts";

interface Turn {
  input: UserMessage;
  queries: Message[];
  actions: unknown[];
  reply?: Pick<AssistantMessage, "api" | "model" | "provider" | "usage" | "timestamp">;
}

/** 只在内存保留完整的工具往返。落盘事件始终是游戏进度的唯一来源。 */
export class GameHistory {
  #key = "";
  #turns: Turn[] = [];
  #offset = 0;
  #pending?: Turn;

  reset() {
    this.#key = "";
    this.#turns = [];
    this.#offset = 0;
    this.#pending = undefined;
  }

  #messages() {
    const messages: Message[] = [];
    for (const turn of this.#turns) {
      messages.push(turn.input, ...turn.queries);
      if (turn.reply && turn.actions.length) {
        const { api, provider, model, timestamp, usage } = turn.reply;
        messages.push({
          role: "assistant",
          api,
          provider,
          model,
          timestamp,
          usage,
          stopReason: "stop",
          content: [{ type: "text", text: JSON.stringify({ actions: turn.actions }) }],
        });
      }
    }
    return messages;
  }

  begin(
    gameId: string,
    connection: ModelConnectionSnapshot,
    eventCount: number,
    buildPrompt: (offset: number) => string,
    storyTools: boolean,
  ) {
    const key = JSON.stringify([
      gameId,
      connection.id,
      connection.model,
      connection.baseUrl,
      storyTools,
    ]);
    if (this.#key !== key) {
      this.reset();
      this.#key = key;
    }
    // 超出工具预算时整组移除早期检索，保留参与者查询、最近一轮和全部已发生的动作。
    this.#pending = undefined;
    this.#trimQueries();
    const messages = this.#messages();
    const input: UserMessage = {
      role: "user",
      content: [{ type: "text", text: buildPrompt(this.#offset) }],
      timestamp: Date.now(),
    };
    const turn: Turn = { input, queries: [], actions: [] };
    const retain = () => {
      if (this.#turns.at(-1) !== turn) {
        this.#turns.push(turn);
        this.#offset = eventCount;
      }
    };
    return {
      messages,
      input,
      recordTools: (message: AssistantMessage, results: ToolResultMessage[]) => {
        const calls = message.content.filter((block) => block.type === "toolCall");
        if (
          !calls.length ||
          calls.length !== results.length ||
          calls.some((call, i) => call.id !== results[i]?.toolCallId)
        ) {
          return;
        }
        retain();
        turn.queries.push(message, ...results);
      },
      accept: (reply: AssistantMessage) => {
        // 不保存原始动作文本或随附的推理，尤其是尚未公开的猜测。
        const { api, model, provider, usage, timestamp } = reply;
        turn.reply = { api, model, provider, usage, timestamp };
        this.#pending = turn;
      },
    };
  }

  committed(actions: readonly unknown[], eventCount: number) {
    const turn = this.#pending;
    if (turn?.reply) {
      if (this.#turns.at(-1) !== turn) {
        this.#turns.push(turn);
      }
      turn.actions.push(...actions);
      this.#offset = eventCount;
    }
  }
  #trimQueries() {
    let remaining = 48000;
    let retainedCast = false;
    for (let i = this.#turns.length - 1; i >= 0; i--) {
      const turn = this.#turns[i]!;
      if (!turn.queries.length) {
        continue;
      }
      const participants = turn.queries.some(
        (m) => m.role === "toolResult" && m.toolName === "get_participants" && !m.isError,
      );
      const size = turn.queries.reduce((n, m) => {
        if (m.role !== "toolResult") {
          return n;
        }
        return (
          n + m.content.reduce((count, c) => count + (c.type === "text" ? c.text.length : 0), 0)
        );
      }, 0);
      if (size > remaining && i < this.#turns.length - 1 && !(participants && !retainedCast)) {
        turn.queries = [];
        continue;
      }
      remaining -= size;
      retainedCast ||= participants;
    }
  }
}

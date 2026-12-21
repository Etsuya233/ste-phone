import { contentText, type Message, type ToolCall } from "@earendil-works/pi-ai";
import type { Category, Game, GameEvent } from "../../src/apps/mind-reader/game-records.ts";
import { inspectGame, moveLabels, play } from "../../src/apps/mind-reader/mind-reader.ts";

const guesses: Record<Category, string[]> = {
  不限范围: ["月亮", "猫", "一本书"],
  现实人物: ["李白", "苏轼", "杜甫"],
  虚构人物: ["孙悟空", "哪吒", "白龙马"],
  我们的世界: ["小红", "小蓝", "朗读会"],
};

const questions = [
  "你想的这个，能在现实里见到吗？",
  "它和书本有关吗？",
  "小时候你就知道它了吗？",
  "它跟旅行有关吗？",
  "它有别的名字吗？",
];

// 和真实模型一样，从开局记录、后续玩家输入和成功的动作工具还原公开局面。
function readGame(messages: Message[]) {
  let game: Game | undefined;
  const actions = new Map<string, GameEvent>();
  for (const message of messages) {
    if (message.role === "user") {
      const input = JSON.parse(contentText(message.content));
      game = game
        ? play(game, input)
        : {
            player: input.player,
            partner: input.role,
            category: input.category,
            createdAt: message.timestamp,
            events: input.events,
            result: input.result,
          };
    }
    if (message.role === "assistant") {
      for (const call of message.content) {
        if (call.type === "toolCall" && Object.hasOwn(moveLabels, call.name)) {
          actions.set(call.id, { type: call.name, ...call.arguments } as GameEvent);
        }
      }
    }
    if (message.role === "toolResult" && !message.isError) {
      const action = actions.get(message.toolCallId);
      if (action) {
        game = play(game!, action);
      }
    }
  }
  if (!game) {
    throw new Error("游戏缺少开局记录");
  }
  return { ...inspectGame(game), category: game.category, result: game.result };
}

/** 模拟模型发出原生工具请求，实际执行正式工具读取预览资料。 */
export function previewGameReply(
  messages: Message[],
  mode: string | null,
  storyTools: boolean,
): ToolCall | string {
  const read = (name: string) =>
    messages.some((m) => m.role === "toolResult" && m.toolName === name);
  const call = (name: string, args: ToolCall["arguments"] = {}): ToolCall => ({
    type: "toolCall",
    id: "game-" + messages.length,
    name,
    arguments: args,
  });
  const game = readGame(messages);
  if (storyTools && !read("get_participants")) {
    return call("get_participants");
  }
  if (storyTools && game.category === "我们的世界") {
    if (!read("list_tables")) {
      return call("list_tables");
    }
    if (!read("browse_records")) {
      return call("browse_records", { table: "characters", limit: 3 });
    }
  }

  const last = messages.at(-1);
  const previous = last?.role === "toolResult" && !last.isError ? last.toolName : undefined;
  if (previous === "question" || previous === "guess") {
    return "等待玩家回答。";
  }
  if (game.result || game.pending) {
    if (previous === "say") {
      return "等对方回应。";
    }
    return call("say", {
      text: game.result ? "这局真有意思！你刚才是怎么想到的？" : "好啦，差点被你绕进去。",
    });
  }
  if (!read("thought")) {
    return call("thought", { text: "这……不会是我吧？" });
  }
  // 第一次故意提交无效问题，收到工具错误后改正。
  if (mode === "invalid" && !read("question")) {
    return call("question", { text: "" });
  }
  const guess = game.questions >= 3 + game.guesses;
  if (previous !== "say") {
    const opening = game.questions ? "让我再想想。" : "心里想好了吗？我来试试。";
    return call("say", { text: guess ? "等下，我有个大胆的猜想。" : opening });
  }
  return guess
    ? call("guess", { text: guesses[game.category][game.guesses]! })
    : call("question", { text: questions[game.questions]! });
}

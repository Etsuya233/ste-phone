import type { Message, ToolCall } from "@earendil-works/pi-ai";
import type { Category, Game } from "../../src/apps/mind-reader/game-records.ts";
import type { Board } from "../../src/apps/mind-reader/mind-reader.ts";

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

function readTurn(messages: Message[]) {
  const user = messages.findLast((m) => m.role === "user");
  if (!user) {
    throw new Error("游戏缺少本轮输入");
  }
  const prompt =
    typeof user.content === "string"
      ? user.content
      : user.content.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("");
  return JSON.parse(prompt) as Board & Pick<Game, "category" | "result">;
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
  const turn = readTurn(messages);
  if (storyTools && !read("get_participants")) {
    return call("get_participants");
  }
  if (storyTools && turn.category === "我们的世界") {
    if (!read("list_tables")) {
      return call("list_tables");
    }
    if (!read("browse_records")) {
      return call("browse_records", { table: "characters", limit: 3 });
    }
  }

  const last = messages.at(-1);
  if (turn.result) {
    return "这局真有意思！你刚才是怎么想到的？";
  }
  if (turn.pending) {
    return "好啦，差点被你绕进去。";
  }
  if (last?.role === "toolResult" && !last.isError) {
    if (last.toolName === "question") {
      return "我先从这里猜起。";
    }
    if (last.toolName === "guess") {
      return "这次我有点把握。";
    }
  }
  // 第一次故意提交无效问题，收到工具错误后改正。
  if (mode === "invalid" && !read("question")) {
    return call("question", { text: "" });
  }
  const guess = turn.questions >= 3 + turn.guesses;
  if (last?.role !== "toolResult" || last.toolName !== "say") {
    const opening = turn.questions ? "让我再想想。" : "心里想好了吗？我来试试。";
    return call("say", { text: guess ? "等下，我有个大胆的猜想。" : opening });
  }
  return guess
    ? call("guess", { text: guesses[turn.category][turn.guesses]! })
    : call("question", { text: questions[turn.questions]! });
}

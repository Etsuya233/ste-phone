import type { Message, ToolCall } from "@earendil-works/pi-ai";
import {
  readGameData,
  type Category,
  type GameStorage,
} from "../../src/apps/mind-reader/game-records.ts";
import type { Board } from "../../src/apps/mind-reader/mind-reader.ts";

export function createPreviewGameStorage(mode: string | null): GameStorage {
  function key(chatId: string, space: string) {
    return "ste-phone-preview-games:" + JSON.stringify([mode, chatId, space]);
  }
  return {
    read(chatId, space) {
      const raw = localStorage.getItem(key(chatId, space));
      return raw === null ? null : readGameData(JSON.parse(raw));
    },
    async write(chatId, space, data) {
      localStorage.setItem(key(chatId, space), JSON.stringify(readGameData(data)));
    },
  };
}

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

/** 模拟模型发出原生工具请求，实际执行正式工具读取预览资料。 */
export function previewGameReply(
  messages: Message[],
  mode: string | null,
  storyTools: boolean,
): ToolCall {
  // 模拟模型在收到一次校验错误后改正，仍以原对局状态作答。
  const user = messages.findLast((m) => m.role === "user" && Array.isArray(m.content));
  const last = messages.at(-1);
  if (mode === "invalid" && last?.role === "toolResult" && last.toolName === "submit_actions") {
    mode = null;
  }
  if (!user) {
    throw new Error("游戏缺少本轮输入");
  }
  const prompt =
    typeof user.content === "string"
      ? user.content
      : user.content.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("");
  const read = (name: string) =>
    messages.some((m) => m.role === "toolResult" && m.toolName === name);
  const call = (name: string, args: ToolCall["arguments"] = {}): ToolCall => ({
    type: "toolCall",
    id: "game-" + messages.length,
    name,
    arguments: args,
  });
  if (storyTools && !read("get_participants")) {
    return call("get_participants");
  }
  if (storyTools && JSON.parse(prompt).category === "我们的世界") {
    if (!read("list_tables")) {
      return call("list_tables");
    }
    if (!read("browse_records")) {
      return call("browse_records", { table: "characters", limit: 3 });
    }
  }
  return call("submit_actions", previewGameOutput(prompt, mode));
}

/** 模拟前三题后第一次猜测，猜错则多问一题。插话与唤醒保留当前待答项。 */
function previewGameOutput(prompt: string, mode: string | null): ToolCall["arguments"] {
  if (mode === "invalid") {
    return {
      actions: [
        { type: "question", text: "重复？" },
        { type: "question", text: "重复？" },
      ],
    };
  }
  const turn = JSON.parse(prompt) as Board & { category: Category; trigger: string };
  if (turn.pending) {
    const text = turn.trigger === "idle" ? "还在想吗？我不急。" : "好啦，差点被你绕进去。";
    return { actions: [{ type: "say", text }] };
  }
  const guess = turn.questions >= 3 + turn.guesses;
  const action = guess
    ? { type: "guess", text: guesses[turn.category][turn.guesses]! }
    : { type: "question", text: questions[turn.questions]! };
  const text = guess
    ? "等下，我有个大胆的猜想。"
    : turn.guesses
      ? "差一点，再给我个机会。"
      : ["心里想好了吗？我来试试。", "先排除几个……", "好，范围小多了。"][turn.questions]!;
  return {
    actions: [
      { type: "expression", text: guess ? "得意" : "思考" },
      { type: "say", text },
      { type: "wait", seconds: guess ? 1.5 : 0.6 },
      action,
    ],
    wakeAfter: 30,
  };
}

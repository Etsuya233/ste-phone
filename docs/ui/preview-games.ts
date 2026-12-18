import {
  readGameData,
  type Category,
  type GameStorage,
} from "../../src/apps/games/game-records.ts";
import type { Board } from "../../src/apps/games/mind-reader.ts";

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

/** 模拟前三题后第一次猜测，猜错则多问一题。插话与唤醒保留当前待答项。 */
export function previewGameOutput(prompt: string, mode: string | null): string {
  if (mode === "invalid") {
    return "模拟非法 JSON";
  }
  const turn = JSON.parse(prompt) as Board & { category: Category; trigger: string };
  if (turn.pending) {
    const text = turn.trigger === "idle" ? "还在想吗？我不急。" : "好啦，差点被你绕进去。";
    return JSON.stringify({ actions: [{ type: "say", text }] });
  }
  const guess = turn.questions >= 3 + turn.guesses;
  const action = guess
    ? { type: "guess", text: guesses[turn.category][turn.guesses] }
    : { type: "question", text: questions[turn.questions] };
  const text = guess
    ? "等下，我有个大胆的猜想。"
    : turn.guesses
      ? "差一点，再给我个机会。"
      : ["心里想好了吗？我来试试。", "先排除几个……", "好，范围小多了。"][turn.questions];
  return JSON.stringify({
    actions: [
      { type: "expression", text: guess ? "得意" : "思考" },
      { type: "say", text },
      { type: "wait", seconds: guess ? 1.5 : 0.6 },
      action,
    ],
    wakeAfter: 30,
  });
}

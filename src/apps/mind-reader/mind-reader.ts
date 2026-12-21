import type { Game, GameEvent, PartnerEvent } from "./game-records.ts";

export const maxQuestions = 20;
export const maxGuesses = 3;
export type Move = PartnerEvent | { type: "resign" };
export const moveLabels: Record<Move["type"], string> = {
  say: "发言",
  thought: "内心独白",
  expression: "表情",
  question: "正式提问",
  guess: "正式猜测",
  requestHint: "求提示",
  resign: "认输",
};
export interface Board {
  questions: number;
  guesses: number;
  expression: string;
  pending?: { type: "question" | "guess"; text: string };
}

/** 只统计真正发生的动作。认输也会结束当前待答题。 */
export function inspectGame(game: Game): Board {
  const board: Board = { questions: 0, guesses: 0, expression: "" };
  for (const { type, text } of game.events) {
    switch (type) {
      case "expression":
        board.expression = text;
        break;
      case "question":
      case "guess":
        if (type === "question") {
          board.questions++;
        } else {
          board.guesses++;
        }
        board.pending = { type, text };
        break;
      case "answer":
      case "verdict":
        delete board.pending;
        break;
    }
  }
  if (game.result) {
    delete board.pending;
  }
  return board;
}

/** 玩家输入和角色工具共用同一套规则。校验只针对当前一步，前面的成功动作始终有效。 */
export function play(game: Game, action: GameEvent): Game {
  const { type } = action;
  if (
    game.result &&
    type !== "chat" &&
    type !== "say" &&
    type !== "thought" &&
    type !== "expression"
  ) {
    throw new Error("对局已经结束");
  }
  if (type === "resign" || type === "playerResign") {
    return {
      ...game,
      events: [...game.events, action],
      result: type === "resign" ? "partnerResigned" : "resigned",
    };
  }
  const text = action.text.trim();
  if (!text) {
    throw new Error("内容不能为空");
  }

  let result = game.result;
  const { pending, questions, guesses } = inspectGame(game);
  switch (type) {
    case "question":
    case "guess":
      if (pending) {
        throw new Error("上一题还没有回答");
      }
      if (type === "question" && questions >= maxQuestions) {
        throw new Error("提问次数已用完，请直接猜测");
      }
      if (type === "guess" && guesses >= maxGuesses) {
        throw new Error("猜测次数已用完");
      }
      break;
    case "answer":
      if (pending?.type !== "question") {
        throw new Error("当前没有待回答的问题");
      }
      break;
    case "verdict":
      if (pending?.type !== "guess" || !["猜对了", "猜错了"].includes(text)) {
        throw new Error("请先等待对方猜测");
      }
      if (text === "猜对了") {
        result = "lost";
      } else if (guesses === maxGuesses) {
        result = "won";
      }
      break;
  }
  return { ...game, events: [...game.events, { type, text }], result };
}

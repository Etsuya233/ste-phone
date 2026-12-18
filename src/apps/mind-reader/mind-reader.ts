import type { Game, GameEvent, PartnerEvent, PlayerEvent } from "./game-records.ts";
import type { ActionPlan } from "../game-sdk/public.ts";

export const maxQuestions = 20;
export const maxGuesses = 3;
export interface Board {
  questions: number;
  guesses: number;
  expression: string;
  pending?: { type: "question" | "guess"; text: string };
}

function applyEvent(board: Board, event: GameEvent): Game["result"] {
  const { type, text } = event;
  if (typeof text !== "string" || !text.trim() || text.length > 500) {
    throw new Error("内容不能为空或超过 500 字");
  }
  switch (type) {
    case "expression":
      board.expression = text;
      break;
    case "say":
    case "chat":
    case "requestHint":
      break;
    case "question":
    case "guess":
      if (board.pending) {
        throw new Error("上一题还没有回答");
      }
      if (type === "question" && ++board.questions > maxQuestions) {
        throw new Error("提问次数已用完，请直接猜测");
      }
      if (type === "guess" && ++board.guesses > maxGuesses) {
        throw new Error("猜测次数已用完");
      }
      board.pending = { type, text };
      break;
    case "answer":
      if (board.pending?.type !== "question") {
        throw new Error("当前没有待回答的问题");
      }
      delete board.pending;
      break;
    case "verdict":
      if (board.pending?.type !== "guess" || !["猜对了", "猜错了"].includes(text)) {
        throw new Error("请先等待对方猜测");
      }
      delete board.pending;
      if (text === "猜对了") {
        return "lost";
      }
      if (board.guesses === maxGuesses) {
        return "won";
      }
      break;
    default:
      throw new Error("未知的游戏动作");
  }
}

function replay(events: GameEvent[]) {
  const board: Board = { questions: 0, guesses: 0, expression: "" };
  let result: Game["result"];
  for (const event of events) {
    if (result) {
      throw new Error("对局已经结束");
    }
    result = applyEvent(board, event);
  }
  return { board, result };
}

export function inspectGame(game: Game): Board {
  return replay(game.events).board;
}

export function validateTranscript(game: Game) {
  const { result } = replay(game.events);
  if (game.result === result) {
    return;
  }
  if (!result && (game.result === "resigned" || game.result === "partnerResigned")) {
    return;
  }
  throw new Error("游戏战绩与对局记录不符");
}

export function respond(game: Game, event: PlayerEvent): Game {
  if (game.result) {
    throw new Error("对局已经结束");
  }
  const input = { type: event.type, text: event.text.trim() };
  const result = applyEvent(inspectGame(game), input);
  return { ...game, events: [...game.events, input], result };
}

export type Move = PartnerEvent | { type: "resign" };
export const moveLabels: Record<Move["type"], string> = {
  say: "发言",
  expression: "表情",
  question: "正式提问",
  guess: "正式猜测",
  requestHint: "求提示",
  resign: "认输",
};

const invalidPlan = "角色动作格式不正确，请重试";

/** 先模拟整批，再交给播放队列，避免先播出台词才发现模型连续提了两题。 */
export function readPlan(game: Game, raw: string): ActionPlan<Move> {
  let value;
  try {
    value = JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, ""));
  } catch {
    throw new Error(invalidPlan);
  }
  if (!Array.isArray(value?.actions) || !value.actions.length || value.actions.length > 8) {
    throw new Error(invalidPlan);
  }
  const board = inspectGame(game);
  const plan: ActionPlan<Move> = { actions: [] };
  let finished = false;
  for (const item of value.actions) {
    if (finished) {
      throw new Error("认输后无法继续行动");
    }
    const type = item?.type;
    if (type === "wait") {
      if (!Number.isFinite(item.seconds) || item.seconds <= 0 || item.seconds > 4) {
        throw new Error(invalidPlan);
      }
      plan.actions.push({ type, seconds: item.seconds });
    } else if (type === "resign") {
      finished = true;
      plan.actions.push({ type });
    } else {
      if (
        !["say", "expression", "question", "guess", "requestHint"].includes(type) ||
        typeof item.text !== "string"
      ) {
        throw new Error(invalidPlan);
      }
      const action: PartnerEvent = { type, text: item.text.trim() };
      if (type === "expression" && action.text.length > 12) {
        throw new Error(invalidPlan);
      }
      applyEvent(board, action);
      plan.actions.push(action);
    }
  }
  if (!finished && !board.pending) {
    throw new Error("角色没有提问或猜测，请重试");
  }
  if (value.wakeAfter != null && !finished) {
    if (!Number.isInteger(value.wakeAfter) || value.wakeAfter < 20 || value.wakeAfter > 180) {
      throw new Error(invalidPlan);
    }
    plan.wakeAfter = value.wakeAfter;
  }
  return plan;
}

export function playMoves(game: Game, moves: Move[]): Game {
  const next = { ...game, events: [...game.events] };
  for (const move of moves) {
    if (move.type === "resign") {
      next.result = "partnerResigned";
    } else {
      next.events.push(move);
    }
  }
  return next;
}

import type { Game, GameEvent, PartnerEvent, PlayerEvent } from "./game-records.ts";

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
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("内容不能为空");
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
export interface ActionPlan {
  actions: (Move | { type: "wait"; seconds: number })[];
  wakeAfter?: number;
}
export const moveLabels: Record<Move["type"], string> = {
  say: "发言",
  expression: "表情",
  question: "正式提问",
  guess: "正式猜测",
  requestHint: "求提示",
  resign: "认输",
};

/** 先模拟整批，再交给播放队列，避免先播出台词才发现模型连续提了两题。 */
export function readPlan(
  game: Game,
  value: { actions: { type: string; text?: string; seconds?: number }[]; wakeAfter?: number },
): ActionPlan {
  if (!Array.isArray(value?.actions) || !value.actions.length) {
    throw new Error("actions 必须是非空数组");
  }
  const board = inspectGame(game);
  const plan: ActionPlan = { actions: [] };
  let finished = false;
  for (const item of value.actions) {
    if (finished) {
      throw new Error("认输后无法继续行动");
    }
    const type = item?.type;
    if (type === "wait") {
      if (
        typeof item.seconds !== "number" ||
        !Number.isFinite(item.seconds) ||
        item.seconds <= 0 ||
        item.seconds > 600
      ) {
        throw new Error("wait.seconds 应大于 0 且不超过 600 秒");
      }
      plan.actions.push({ type, seconds: item.seconds });
    } else if (type === "resign") {
      finished = true;
      plan.actions.push({ type });
    } else {
      if (!Object.hasOwn(moveLabels, type) || typeof item.text !== "string") {
        throw new Error("未知动作或缺少 text：" + type);
      }
      const action: PartnerEvent = { type: type as PartnerEvent["type"], text: item.text.trim() };
      applyEvent(board, action);
      plan.actions.push(action);
    }
  }
  if (!finished && !board.pending) {
    throw new Error("角色没有提问或猜测");
  }
  if (value.wakeAfter != null && !finished) {
    if (!Number.isInteger(value.wakeAfter) || value.wakeAfter < 1 || value.wakeAfter > 600) {
      throw new Error("wakeAfter 应为 1 至 600 的整数秒数");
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

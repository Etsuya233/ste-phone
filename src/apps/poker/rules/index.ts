import { localTime } from "../domain.ts";
import type { Action, Card, Play, Rules, Table } from "../domain.ts";
import { beats, compareCards, evaluate, jokers, ordinaryCards } from "./hands.ts";

export { compareCards } from "./hands.ts";
export { legalPlays } from "./legal-plays.ts";

export const defaultRules: Rules = {
  clockwise: true,
  jokers: false,
  wild: true,
  rocketBeatsStraightFlush: true,
  bombBeatsSmall: true,
  straightFlushBeatsSmall: true,
  requireDiamondFour: true,
  flushSuitFirst: false,
  reentry: true,
};

export function deal(count: number, rules: Rules, random = Math.random): Table {
  if (count !== 3 && count !== 4) {
    throw new Error("锄大地需要三人或四人入座");
  }
  // 座号始终顺时针递增，起发座位随机，发牌和出牌方向一致。
  const deck = rules.jokers ? [...ordinaryCards, ...jokers] : [...ordinaryCards];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  const start = Math.floor(random() * count);
  const hands = Array.from({ length: count }, (): Card[] => []);
  const step = rules.clockwise ? 1 : count - 1;
  deck.forEach((card, i) => hands[(start + i * step) % count]!.push(card));
  hands.forEach((hand) => hand.sort(compareCards));
  return {
    rules: { ...rules },
    hands,
    turn: hands.findIndex((hand) => hand.includes("♦4")),
    turnId: 0,
    winner: null,
    target: null,
    events: [],
  };
}

/** 过牌后可再入时，只需依次询问到最后出牌者。不可再入时，跳过本轮已经放弃的人。 */
function nextSeat(table: Table, seat: number): number {
  const passed = new Set<number>();
  if (!table.rules.reentry) {
    for (let i = table.events.length - 1; i >= 0; i--) {
      const event = table.events[i]!;
      if (event.type !== "skip_turn") {
        continue;
      }
      if (event.cleared) {
        break;
      }
      passed.add(event.seat);
    }
  }
  const count = table.hands.length;
  const step = table.rules.clockwise ? 1 : count - 1;
  let next = (seat + step) % count;
  while (passed.has(next)) {
    next = (next + step) % count;
  }
  return next;
}

type PlayAction = Extract<Action, { type: "play_cards" }>;

function checkDeclaration({ cards, wildcards = {} }: PlayAction, rules: Rules): void {
  const playedJokers = cards.filter((card) => jokers.includes(card));
  const declarations = Object.entries(wildcards);
  if (playedJokers.length === cards.length || !playedJokers.length) {
    if (declarations.length) {
      throw new Error("只有王与普通牌组合时才能声明替代牌");
    }
    return;
  }
  if (!rules.wild) {
    throw new Error("本局王只能单打或组成王炸");
  }
  if (
    declarations.length !== playedJokers.length ||
    !playedJokers.every((card) => Object.hasOwn(wildcards, card))
  ) {
    throw new Error("请为打出的每张王各声明一张替代牌");
  }
  if (declarations.some(([, face]) => !ordinaryCards.includes(face))) {
    throw new Error("王只能替代带花色的普通牌");
  }
  // 只检查本手中的冲突，不得借声明推断别人的手牌。
  if (new Set(cards.map((card) => wildcards[card] ?? card)).size !== cards.length) {
    throw new Error("替代后同一手不能有重复牌面");
  }
}

function checkPlay(table: Table, seat: number, action: PlayAction): Play {
  const { cards, wildcards } = action;
  if (!cards.length || cards.length > 5) {
    throw new Error("每手只能出一至五张牌");
  }
  if (
    new Set(cards).size !== cards.length ||
    !cards.every((card) => table.hands[seat]!.includes(card))
  ) {
    throw new Error("请选择自己持有的牌，同一张牌不能重复打出");
  }
  if (table.turnId === 0 && table.rules.requireDiamondFour && !cards.includes("♦4")) {
    throw new Error("首手必须包含实体 ♦4");
  }
  checkDeclaration(action, table.rules);
  const value = evaluate(cards, wildcards, table.rules);
  if (!value) {
    throw new Error("这些牌不能组成合法牌型");
  }
  const { target, rules } = table;
  if (target && !beats(value, evaluate(target.cards, target.wildcards, rules)!, rules)) {
    throw new Error(`这手牌压不住上一手${target.handType}`);
  }
  const play: Play = { cards: [...cards], handType: value.handType };
  if (wildcards && Object.keys(wildcards).length) {
    play.wildcards = { ...wildcards };
  }
  return play;
}

/** 一次提交只追加一条公开记录。聊天保留出牌机会，清台和胜负随该次动作生效。 */
export function applyAction(table: Table, seat: number, turnId: number, action: Action): Table {
  if (table.turn === null) {
    throw new Error("本局已经结束");
  }
  if (!Number.isInteger(seat) || !table.hands[seat]) {
    throw new Error("座位不存在");
  }
  const seq = table.events.length + 1;
  const time = localTime();
  if (action.type === "say") {
    if (!action.text.trim()) {
      throw new Error("发言不能为空");
    }
    return {
      ...table,
      events: [...table.events, { seq, seat, time, type: "say", text: action.text }],
    };
  }
  if (turnId !== table.turnId || seat !== table.turn) {
    throw new Error("出牌机会已改变或尚未轮到你");
  }
  if (action.type === "skip_turn") {
    if (!table.target) {
      throw new Error("自由出牌时不能过牌");
    }
    const next = nextSeat(table, seat);
    const cleared = next === table.target.seat;
    return {
      ...table,
      turn: next,
      turnId: seq,
      target: cleared ? null : table.target,
      events: [...table.events, { seq, seat, time, type: "skip_turn", next, cleared }],
    };
  }
  const play = checkPlay(table, seat, action);
  const hand = table.hands[seat].filter((card) => !play.cards.includes(card));
  const next = hand.length ? nextSeat(table, seat) : null;
  return {
    ...table,
    hands: table.hands.with(seat, hand),
    turn: next,
    turnId: seq,
    winner: next === null ? seat : null,
    target: { seat, ...play },
    events: [
      ...table.events,
      { seq, seat, time, type: "play_cards", ...play, remaining: hand.length, next },
    ],
  };
}

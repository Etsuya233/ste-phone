import type { Card, Table, TableEvent, Wildcards } from "../domain.ts";
import { beats, compareCards, evaluate, jokers } from "../rules/hands.ts";
import { legalPlays } from "../rules/legal-plays.ts";

export type Move = Exclude<TableEvent, { type: "say" }>;
export type Pile = {
  play?: Extract<Move, { type: "play_cards" }>;
  pass?: Extract<Move, { type: "skip_turn" }>;
};

// 快速连出时，牌局可能领先画面几手。暂时还原尚未播放的牌，避免提前报单或手牌凭空消失。
export function handsAt({ hands, events, turnId }: Table, seq: number) {
  if (turnId === seq) {
    return hands;
  }
  const shown = hands.slice();
  for (let i = seq; i < turnId; i++) {
    const event = events[i]!;
    if (event.type === "play_cards") {
      shown[event.seat] = [...shown[event.seat]!, ...event.cards].sort(compareCards);
    }
  }
  return shown;
}

// 清台的最后一次过牌仍归入上一轮，新一轮从下一手领出开始。
export function rounds(events: TableEvent[]) {
  const result: Move[][] = [];
  let round: Move[] = [];
  for (const event of events) {
    if (event.type === "say") {
      continue;
    }
    if (!round.length) {
      result.push(round);
    }
    round.push(event);
    if (event.type === "skip_turn" && event.cleared) {
      round = [];
    }
  }
  return result;
}

/** 仅从公开动作还原正在展示的这一轮。收牌期间仍要看得到最后一个「过」。 */
export function currentRound(events: TableEvent[], seq: number, gathering: boolean) {
  const piles = new Map<number, Pile>();
  let leader: number | undefined;
  for (let i = seq - 1; i >= 0; i--) {
    const event = events[i]!;
    if (event.type === "say") {
      continue;
    }
    if (event.type === "skip_turn" && event.cleared && !(gathering && event.seq === seq)) {
      break;
    }
    const pile = piles.get(event.seat) ?? {};
    // 同一席可以再入。只有发生在该席最近一次出牌之后的过牌才显示。
    if (event.type === "play_cards") {
      leader ??= event.seat;
      pile.play ??= event;
    } else if (!pile.play) {
      pile.pass ??= event;
    }
    piles.set(event.seat, pile);
  }
  return { piles, leader };
}

export interface TablePlayContext {
  /** 当前轮各席的出牌与过牌。 */
  piles: Map<number, Pile>;
  /** 上一轮各席最后一次出牌与过牌，供新一轮尚未行动的座位淡化回看。 */
  previousPiles: Map<number, Pile>;
  /** 当前轮最大/领出席位。 */
  leader?: number;
  /** 当前轮中，在领出之前最近被压掉的那一手牌（用于主牌台后景层叠）。 */
  previousPlay?: Extract<Move, { type: "play_cards" }>;
  /** 上一轮收尾的那一手牌（用于刚清台、自由出牌时淡化参考）。 */
  lastClearedPlay?: Extract<Move, { type: "play_cards" }>;
}

/** 汇总牌桌展示所需的当前轮牌面、被压掉的上一手，以及上一轮回看参考。 */
export function tablePlayContext(
  events: TableEvent[],
  seq: number,
  gathering: boolean,
): TablePlayContext {
  const cur = currentRound(events, seq, gathering);

  // 找到最近一次已经结束的清台节点，还原上一轮各席最后的出牌/过牌。
  let prevRound: ReturnType<typeof currentRound> | undefined;
  for (let i = seq - 1; i >= 0; i--) {
    const event = events[i]!;
    if (event.type === "skip_turn" && event.cleared && !(gathering && event.seq === seq)) {
      prevRound = currentRound(events, event.seq, true);
      break;
    }
  }
  const previousPiles = prevRound?.piles ?? new Map<number, Pile>();
  const lastClearedPlay =
    cur.piles.size === 0 && prevRound?.leader !== undefined
      ? prevRound.piles.get(prevRound.leader)?.play
      : undefined;

  let previousPlay: Extract<Move, { type: "play_cards" }> | undefined;
  if (cur.piles.size > 0) {
    let seenLead = false;
    for (let i = seq - 1; i >= 0; i--) {
      const event = events[i]!;
      if (event.type === "say") {
        continue;
      }
      if (event.type === "skip_turn" && event.cleared && !(gathering && event.seq === seq)) {
        break;
      }
      if (event.type === "play_cards") {
        if (!seenLead) {
          seenLead = true;
        } else {
          previousPlay = event;
          break;
        }
      }
    }
  }

  return {
    piles: cur.piles,
    previousPiles,
    leader: cur.leader,
    previousPlay,
    lastClearedPlay,
  };
}

export interface DeckEntry {
  round: number;
  play: Extract<Move, { type: "play_cards" }>;
  passes: number[];
  cleared: boolean;
  isCurrentLead: boolean;
}

/** 将截至 seq 的所有出牌整理为可滚动的牌堆卡片列表，连续过牌合并附注在对应手牌下方。 */
export function playStackEntries(
  events: TableEvent[],
  seq: number,
  gathering: boolean,
): DeckEntry[] {
  const entries: DeckEntry[] = [];
  let round = 1;
  for (let i = 0; i < seq; i++) {
    const event = events[i]!;
    if (event.type === "say") {
      continue;
    }
    if (event.type === "play_cards") {
      entries.push({ round, play: event, passes: [], cleared: false, isCurrentLead: false });
      continue;
    }
    const last = entries.at(-1);
    if (last) {
      last.passes.push(event.seat);
      if (event.cleared) {
        if (!(gathering && event.seq === seq)) {
          last.cleared = true;
        }
        round += 1;
      }
    }
  }
  const latest = entries.at(-1);
  if (latest && !latest.cleared) {
    latest.isCurrentLead = true;
  }
  return entries;
}

export function position(seat: number, viewer: number, count: number) {
  const relative = (seat + count - viewer) % count;
  if (relative === 0) {
    return "bottom";
  }
  if (relative === 1) {
    return "left";
  }
  return relative === count - 1 ? "right" : "top";
}

// CSS 椭圆路径从右侧开始。越过起点、三人局空位和已过牌座位时仍沿房规方向行进。
export function turnPath(
  from: number,
  to: number,
  viewer: number,
  count: number,
  clockwise: boolean,
) {
  const distances = { right: 0, bottom: 25, left: 50, top: 75 };
  const start = distances[position(from, viewer, count)];
  let end = distances[position(to, viewer, count)];
  if (clockwise && end < start) {
    end += 100;
  }
  if (!clockwise && end > start) {
    end -= 100;
  }
  return { "--from": start + "%", "--to": end + "%" };
}

export interface SelectionPreview {
  tone: "valid" | "warn" | "invalid";
  text: string;
}

/** 根据当前牌桌规则和压牌目标，实时预览用户已选手牌的牌型与是否可出。 */
export function previewSelection(
  table: Table,
  cards: Card[],
  wildcards?: Wildcards,
): SelectionPreview | null {
  if (!cards.length) {
    return null;
  }
  if (cards.length > 5) {
    return { tone: "invalid", text: "最多选 5 张" };
  }
  const playedJokers = cards.filter((card) => jokers.includes(card));
  if (playedJokers.length > 0 && playedJokers.length < cards.length) {
    if (!table.rules.wild) {
      return { tone: "invalid", text: "王不能配牌" };
    }
    const declared = wildcards ? Object.keys(wildcards).length : 0;
    if (declared !== playedJokers.length) {
      const hasMatch = !legalPlays(table, { cards })[Symbol.iterator]().next().done;
      return hasMatch
        ? { tone: "warn", text: "含万能王 · 点「声明」" }
        : { tone: "invalid", text: "暂无法配成合法牌" };
    }
  }
  const value = evaluate(cards, wildcards, table.rules);
  if (!value) {
    return { tone: "invalid", text: "非合法牌型" };
  }
  if (table.turnId === 0 && table.rules.requireDiamondFour && !cards.includes("♦4")) {
    return { tone: "warn", text: `${value.handType} · 首手须带♦4` };
  }
  if (table.target) {
    const target = evaluate(table.target.cards, table.target.wildcards, table.rules)!;
    return beats(value, target, table.rules)
      ? { tone: "valid", text: `${value.handType} · 可压过` }
      : { tone: "invalid", text: `${value.handType} · 压不住` };
  }
  return { tone: "valid", text: `${value.handType} · 可出` };
}

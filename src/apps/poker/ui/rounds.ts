import type { Table, TableEvent } from "../domain.ts";
import { compareCards } from "../rules/hands.ts";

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

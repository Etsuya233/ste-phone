import type { Card, HandType, Rules, Wildcards } from "../domain.ts";

const ranks = ["4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2", "3"];
const suits = ["♦", "♣", "♥", "♠"];
export const cardsByRank = ranks.map((rank) => suits.map((suit) => suit + rank));
export const ordinaryCards = cardsByRank.flat();
export const jokers = ["小王", "大王"];
const order = new Map([...ordinaryCards, ...jokers].map((card, i) => [card, i]));

export function compareCards(a: Card, b: Card): number {
  return order.get(a)! - order.get(b)!;
}

export function rankOf(card: Card): number {
  return Math.floor(order.get(card)! / suits.length);
}

interface Value {
  handType: HandType;
  /** 同型逐项比较，未列出的牌面不参与判定。 */
  tieBreak: number[];
}

/** 调用前已核对实体和声明。单张王与王炸保留本来的身份。 */
export function evaluate(
  cards: Card[],
  wildcards: Wildcards | undefined,
  rules: Rules,
): Value | null {
  if (cards.length === 1) {
    return { handType: "单张", tieBreak: [order.get(cards[0]!)!] };
  }
  if (cards.length === 2 && cards.every((card) => jokers.includes(card))) {
    return { handType: "王炸", tieBreak: [] };
  }
  const sorted = cards.map((card) => wildcards?.[card] ?? card).sort(compareCards);
  const highest = sorted.at(-1)!;
  const high = order.get(highest)!;
  const rank = rankOf(highest);
  if (cards.length < 5) {
    if (rankOf(sorted[0]!) !== rank) {
      return null;
    }
    if (cards.length === 2) {
      return { handType: "对子", tieBreak: [high] };
    }
    return { handType: cards.length === 3 ? "三张" : "炸弹", tieBreak: [rank] };
  }

  const points = sorted.map(rankOf);
  const straight = points.every((point, i) => point === points[0]! + i);
  const flush = sorted.every((card) => card[0] === highest[0]);
  if (straight) {
    return { handType: flush ? "同花顺" : "顺子", tieBreak: [high] };
  }
  if (flush) {
    const suit = high % suits.length;
    const descending = points.reverse();
    return {
      handType: "同花",
      tieBreak: rules.flushSuitFirst ? [suit, ...descending] : [...descending, suit],
    };
  }

  // 两种排序分别为 AABBB、AAABB，中间一张一定属于三张。
  if (
    points[0] === points[1] &&
    points[3] === points[4] &&
    (points[2] === points[0] || points[2] === points[4])
  ) {
    return { handType: "三带二", tieBreak: [points[2]!] };
  }
  return null;
}

/** 先判定牌型之间能否跟牌，查询也据此跳过无关张数。 */
export function canChallenge(type: HandType, target: HandType, rules: Rules): boolean {
  if (type === target) {
    return type !== "王炸";
  }
  if (type === "王炸") {
    return target !== "同花顺" || rules.rocketBeatsStraightFlush;
  }
  if (target === "王炸") {
    return type === "同花顺" && !rules.rocketBeatsStraightFlush;
  }
  const small = target === "单张" || target === "对子" || target === "三张";
  if (type === "同花顺") {
    return !small || rules.straightFlushBeatsSmall;
  }
  if (type === "炸弹") {
    return target !== "同花顺" && (!small || rules.bombBeatsSmall);
  }
  if (type === "三带二") {
    return target === "同花" || target === "顺子";
  }
  return type === "同花" && target === "顺子";
}

export function beats(play: Value, target: Value, rules: Rules): boolean {
  if (play.handType !== target.handType) {
    return canChallenge(play.handType, target.handType, rules);
  }
  for (const [i, value] of play.tieBreak.entries()) {
    if (value !== target.tieBreak[i]) {
      return value > target.tieBreak[i]!;
    }
  }
  return false;
}

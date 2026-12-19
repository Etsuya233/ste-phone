import type { Card, HandType, Play, Table, Wildcards } from "../domain.ts";
import {
  beats,
  canChallenge,
  cardsByRank,
  compareCards,
  evaluate,
  jokers,
  ordinaryCards,
  rankOf,
} from "./hands.ts";

interface Filter {
  handType?: HandType;
  /** 指定整手实体牌，忽略顺序。声明可只指定其中一张王。 */
  cards?: Card[];
  wildcards?: Wildcards;
}

const types: [HandType, number][] = [
  ["单张", 1],
  ["对子", 2],
  ["三张", 3],
  ["顺子", 5],
  ["同花", 5],
  ["三带二", 5],
  ["炸弹", 4],
  ["同花顺", 5],
  ["王炸", 2],
];

function* choose(cards: Card[], count: number, start = 0, picked: Card[] = []): Iterable<Card[]> {
  if (!count) {
    yield picked.slice();
    return;
  }
  for (let i = start; i <= cards.length - count; i++) {
    picked.push(cards[i]!);
    yield* choose(cards, count - 1, i + 1, picked);
    picked.pop();
  }
}

function* selections(table: Table, hand: Card[], filter: Filter): Iterable<Card[]> {
  const sizes = new Set<number>();
  for (const [type, size] of types) {
    if (filter.handType && filter.handType !== type) {
      continue;
    }
    if (!table.target || canChallenge(type, table.target.handType, table.rules)) {
      sizes.add(size);
    }
  }
  if (filter.cards) {
    const { cards } = filter;
    if (
      sizes.has(cards.length) &&
      new Set(cards).size === cards.length &&
      cards.every((card) => hand.includes(card))
    ) {
      yield cards.toSorted(compareCards);
    }
    return;
  }
  for (const size of sizes) {
    yield* choose(hand, size);
  }
}

/**
 * 对双王先根据实牌能组成的牌型缩小范围，再调用与正式出牌相同的判型和比较。
 * 五张牌只可能是三带二、同花或五个点数连续的顺子。同花顺按牌面去重。
 */
function* replacements(natural: Card[], count: number): Iterable<Card[]> {
  const ranks = new Set(natural.map(rankOf));
  const five = natural.length + count === 5;
  if (!five && ranks.size > 1) {
    return;
  }
  // 对子、三张、炸弹及已有两个点数的三带二，只能补已有点数缺少的花色。
  if (!five || ranks.size === 2) {
    const possible = [...ranks].flatMap((rank) => cardsByRank[rank]!).sort(compareCards);
    yield* choose(
      possible.filter((card) => !natural.includes(card)),
      count,
    );
    return;
  }

  if (ranks.size === 1) {
    // 三张同点实牌加双王，双王可以补任意其他点数的对子。
    for (const [rank, cards] of cardsByRank.entries()) {
      if (!ranks.has(rank)) {
        yield* choose(cards, count);
      }
    }
    return;
  }

  const suit = natural[0]![0];
  const flush = natural.every((card) => card[0] === suit);
  const lowest = Math.min(...ranks);
  const highest = Math.max(...ranks);
  const straight = ranks.size === natural.length && highest - lowest <= 4;
  if (flush || straight) {
    const candidates = ordinaryCards.filter((card) => {
      const rank = rankOf(card);
      return (
        !ranks.has(rank) &&
        ((flush && card[0] === suit) || (straight && rank >= highest - 4 && rank <= lowest + 4))
      );
    });
    yield* choose(candidates, count);
  }
}

function* declarations(
  cards: Card[],
  wild: boolean,
  requested: [string, Card][],
): Iterable<Wildcards | undefined> {
  const playedJokers = jokers.filter((card) => cards.includes(card));
  if (!playedJokers.length || cards.length === playedJokers.length) {
    if (!requested.length) {
      yield undefined;
    }
    return;
  }
  if (!wild || requested.some(([joker]) => !playedJokers.includes(joker))) {
    return;
  }
  const natural = cards.filter((card) => !playedJokers.includes(card));
  for (const faces of replacements(natural, playedJokers.length)) {
    // 双王对调等价。默认小王对应较小牌面，指定了替代条件时才考虑对调。
    const assignment = Object.fromEntries(playedJokers.map((joker, i) => [joker, faces[i]!]));
    if (requested.every(([joker, face]) => assignment[joker] === face)) {
      yield assignment;
    } else if (playedJokers.length === 2) {
      const swapped: Wildcards = { 小王: faces[1]!, 大王: faces[0]! };
      if (requested.every(([joker, face]) => swapped[joker] === face)) {
        yield swapped;
      }
    }
  }
}

/** 默认惰性枚举全部合法声明，供牌桌提示、选牌和 Agent 查询共用。 */
export function* legalPlays(table: Table, filter: Filter = {}): Iterable<Play> {
  if (table.turn === null) {
    return;
  }
  const { target, rules, turn } = table;
  const previous = target && evaluate(target.cards, target.wildcards, rules);
  const requested = Object.entries(filter.wildcards ?? {});
  for (const cards of selections(table, table.hands[turn]!, filter)) {
    if (table.turnId === 0 && rules.requireDiamondFour && !cards.includes("♦4")) {
      continue;
    }
    for (const wildcards of declarations(cards, rules.wild, requested)) {
      const value = evaluate(cards, wildcards, rules);
      if (!value || (filter.handType && value.handType !== filter.handType)) {
        continue;
      }
      if (previous && !beats(value, previous, rules)) {
        continue;
      }
      const play: Play = { cards: [...cards], handType: value.handType };
      if (wildcards) {
        play.wildcards = wildcards;
      }
      yield play;
    }
  }
}

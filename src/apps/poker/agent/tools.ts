import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "typebox";
import {
  handTypes,
  localTime,
  type Action,
  type HandType,
  type Play,
  type Table,
  type TableEvent,
} from "../domain.ts";
import { legalPlays } from "../rules/index.ts";
import { privateState } from "./protocol.ts";

const strict = { additionalProperties: false };
const cards = Type.Array(Type.String());
const wildcards = Type.Optional(
  Type.Object({ 小王: Type.Optional(Type.String()), 大王: Type.Optional(Type.String()) }, strict),
);
const filter = Type.Object(
  {
    handType: Type.Optional(Type.Union(handTypes.map(({ name }) => Type.Literal(name)))),
    cards: Type.Optional(cards),
    wildcards,
  },
  strict,
);

function result(value: object) {
  const details = "time" in value ? value : { ...value, time: localTime() };
  return { content: [{ type: "text" as const, text: JSON.stringify(details) }], details };
}

function list(table: Table, seat: number, criteria?: Parameters<typeof legalPlays>[1]) {
  if (table.turn !== seat) {
    throw new Error("尚未轮到你出牌");
  }
  const canSkip = table.target !== null;
  const plays = legalPlays(table, criteria);
  if (criteria && Object.keys(criteria).length) {
    return result({ canSkip, plays: [...plays] });
  }
  // 双王可产生大量声明。无条件时逐项统计，按指定条件展开时给出全部匹配项。
  const summary = new Map<
    HandType,
    { handType: HandType; count: number; example: Omit<Play, "handType"> }
  >();
  for (const { handType, cards, wildcards } of plays) {
    const item = summary.get(handType);
    if (item) {
      item.count++;
    } else {
      summary.set(handType, { handType, count: 1, example: { cards, wildcards } });
    }
  }
  return result({ canSkip, summary: [...summary.values()] });
}

const sayParams = Type.Object({ text: Type.String() }, strict);
const playParams = Type.Object({ cards, wildcards }, strict);
const queryParams = Type.Object({ filter: Type.Optional(filter) }, strict);
const empty = Type.Object({}, strict);

/** 身份和出牌机会由当前席的请求绑定，工具没有指定席位或机会的参数。 */
export function gameTools(
  seat: number,
  table: () => Table,
  commit: (action: Action) => TableEvent,
): AgentTool[] {
  const say: AgentTool<typeof sayParams> = {
    name: "say",
    label: "发言",
    description: "立即公开说一句非空的话，不消耗出牌机会。",
    parameters: sayParams,
    async execute(_id, { text }, signal) {
      signal?.throwIfAborted();
      return result(commit({ type: "say", text }));
    },
  };
  const play: AgentTool<typeof playParams> = {
    name: "play_cards",
    label: "出牌",
    description:
      '轮到你时一次打出 cards 里的实体牌。如 ["♦8","小王"]，另用 wildcards 声明 {"小王":"♥8"}。',
    parameters: playParams,
    async execute(_id, { cards, wildcards }, signal) {
      signal?.throwIfAborted();
      return result(commit({ type: "play_cards", cards, wildcards }));
    },
  };
  return [
    say,
    play,
    {
      name: "skip_turn",
      label: "过牌",
      description: "轮到你跟牌时放弃本次出牌机会。",
      parameters: empty,
      async execute(_id, _args, signal) {
        signal?.throwIfAborted();
        return result(commit({ type: "skip_turn" }));
      },
    },
    ...privateTools(seat, table),
  ];
}

function privateTools(seat: number, table: () => Table): AgentTool[] {
  const query: AgentTool<typeof queryParams> = {
    name: "list_legal_plays",
    label: "可出的牌",
    description:
      "轮到你时查询能否过牌、各牌型数量和出牌示例。用 filter 按牌型、整组实体牌或部分万能牌声明展开全部匹配方案。",
    parameters: queryParams,
    async execute(_id, { filter }, signal) {
      signal?.throwIfAborted();
      return list(table(), seat, filter);
    },
  };
  return [
    {
      name: "get_game_state",
      label: "查看牌局",
      description: "私下查看自己的手牌、各席余牌数、待压的牌和当前出牌人。",
      parameters: empty,
      async execute(_id, _args, signal) {
        signal?.throwIfAborted();
        return result(privateState(table(), seat));
      },
    },
    query,
  ];
}

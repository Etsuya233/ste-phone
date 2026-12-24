import test from "node:test";
import assert from "node:assert/strict";
import type { Card, HandType, Rules, Table, Wildcards } from "./domain.ts";
import { applyAction, compareCards, deal, defaultRules, legalPlays } from "./rules/index.ts";

const points = ["4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2", "3"];
const deck = points.flatMap((point) => ["♦", "♣", "♥", "♠"].map((suit) => suit + point));

function board(hands: Card[][], rules: Partial<Rules> = {}): Table {
  return {
    rules: { ...defaultRules, jokers: true, requireDiamondFour: false, ...rules },
    hands,
    turn: 0,
    turnId: 0,
    winner: null,
    target: null,
    events: [],
  };
}

function play(table: Table, cards: Card[], wildcards?: Wildcards): Table {
  return applyAction(table, table.turn!, table.turnId, { type: "play_cards", cards, wildcards });
}

function pass(table: Table): Table {
  return applyAction(table, table.turn!, table.turnId, { type: "skip_turn" });
}

test("按随机起点顺时针发完整副牌，起手永远交给实体 ♦4 的持有者", () => {
  assert.throws(() => deal(2, defaultRules), /三人或四人/);
  for (const count of [3, 4]) {
    for (const jokers of [false, true]) {
      const cards = jokers ? [...deck, "小王", "大王"] : deck;
      for (let start = 0; start < count; start++) {
        // 让洗牌中的每张牌都与自己交换，最后一次随机数只控制发牌起点。
        let calls = 0;
        const random = () => (++calls === cards.length ? start / count : 0.9999);
        const initial = deal(count, { ...defaultRules, jokers }, random);
        assert.equal(initial.turn, start);
        assert.equal(initial.turnId, 0);
        assert.equal(initial.events.length, 0);
        initial.hands.forEach((hand, seat) => {
          assert.deepEqual(
            hand,
            cards.filter((_, i) => (start + i) % count === seat),
          );
        });
      }
    }
  }
});

for (const count of [3, 4]) {
  test(`${count} 人逆时针发牌、压牌、跳过已弃权者，清台后再从赢家的右手边开始跟牌`, () => {
    const rules = { ...defaultRules, clockwise: false, reentry: false };
    const dealt = deal(count, rules, () => 0.9999);
    assert.equal(dealt.turn, count - 1);
    assert.ok(dealt.hands[count - 2]!.includes("♣4"));
    const hands = [["♦4", "♥5"], ["♦5", "♥7", "♣8"], ["♣4"], ["♠4"]].slice(0, count);
    let table = play(board(hands, rules), ["♦4"]);
    for (let seat = count - 1; seat > 1; seat--) {
      assert.equal(table.turn, seat);
      table = pass(table);
    }
    assert.equal(table.turn, 1);
    table = play(table, ["♦5"]);
    assert.equal(table.turn, 0);
    table = pass(table);
    assert.equal(table.target, null);
    assert.equal(table.turn, 1);
    table = play(table, ["♥7"]);
    assert.equal(table.turn, 0);
    assert.equal(pass(table).turn, count - 1);
  });
}

test("开局聊天保留原文与出牌机会，先手不能过牌，替代的 ♦4 不能代替实体", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 0, 1, 9, 8, 7) });
  const table = board([["♦4", "♣4", "大王"], ["♦5"], ["♦6"]], { requireDiamondFour: true });
  const saved = structuredClone(table);
  const chat = applyAction(table, 2, 34, { type: "say", text: " 先出？ " });
  assert.equal(chat.turnId, 0);
  assert.deepEqual(chat.events, [
    { time: "09:08:07", seq: 1, type: "say", seat: 2, text: " 先出？ " },
  ]);
  assert.throws(() => applyAction(chat, 1, 0, { type: "say", text: "  " }), /不能为空/);
  assert.throws(() => applyAction(chat, 1, 0, { type: "play_cards", cards: ["♦5"] }), /轮到/);
  assert.throws(() => pass(chat), /自由出牌/);
  assert.throws(() => play(chat, ["♣4", "大王"], { 大王: "♦4" }), /实体/);
  assert.ok([...legalPlays(chat)].every((item) => item.cards.includes("♦4")));
  const next = play(chat, ["♦4", "♣4"]);
  assert.equal(next.turnId, 2);
  assert.equal(next.turn, 1);
  assert.deepEqual(next.hands[0], ["大王"]);
  assert.deepEqual(table, saved);
  assert.equal(
    play({ ...chat, rules: { ...chat.rules, requireDiamondFour: false } }, ["大王"]).turn,
    1,
  );
});

for (const reentry of [false, true]) {
  test(`过牌后${reentry ? "可" : "不可"}再入，清台后恢复全员资格，旧出牌机会失效`, (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 0, 1, 9, 8, 7) });
    let table = board([["♦4", "♥5"], ["♦5"], ["♦6", "♦7", "♦8"], ["♠4"]], { reentry });
    table = pass(play(table, ["♦4"]));
    const oldTurn = table.turnId;
    table = play(table, ["♦6"]);
    table = applyAction(table, 0, 1, { type: "say", text: "压不住" });
    table = pass(pass(table));
    if (reentry) {
      assert.equal(table.turn, 1);
      assert.equal(table.target?.seat, 2);
      table = pass(table);
    }
    assert.equal(table.turn, 2);
    assert.equal(table.target, null);
    assert.deepEqual(table.events.at(-1), {
      type: "skip_turn",
      seat: reentry ? 1 : 0,
      time: "09:08:07",
      seq: reentry ? 7 : 6,
      cleared: true,
      next: 2,
    });
    assert.throws(() => pass(table), /自由出牌/);
    assert.throws(
      () => applyAction(table, 2, oldTurn, { type: "play_cards", cards: ["♦7"] }),
      /机会/,
    );
    table = play(table, ["♦7"]);
    assert.equal(table.turn, 3);
    assert.equal(pass(pass(table)).turn, 1);
  });
}

test("不可再入时成功跟牌也要跳过已过的下家", () => {
  let table = board([["♦4", "♣6", "♥9"], ["♣5"], ["♠5", "♣9"]], { reentry: false });
  table = play(pass(play(table, ["♦4"])), ["♠5"]);
  table = play(table, ["♣6"]);
  assert.equal(table.turn, 2);
  assert.equal(pass(table).turn, 0);
});

test("最后一手同步锁定赢家，无下一席，不再接受聊天、出牌、过牌或返回提示", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 0, 1, 9, 8, 7) });
  const table = board([["♦8", "小王"], ["♣8"], ["♦6"]]);
  const cards = ["♦8", "小王"];
  const wildcards = { 小王: "♣8" };
  const end = play(table, cards, wildcards);
  cards.reverse();
  wildcards.小王 = "♠8";
  assert.equal(end.winner, 0);
  assert.equal(end.turn, null);
  assert.deepEqual(end.events, [
    {
      time: "09:08:07",
      seq: 1,
      seat: 0,
      type: "play_cards",
      cards: ["♦8", "小王"],
      wildcards: { 小王: "♣8" },
      handType: "对子",
      remaining: 0,
      next: null,
    },
  ]);
  assert.deepEqual(end.hands, [[], ["♣8"], ["♦6"]]);
  assert.deepEqual([...legalPlays(end)], []);
  assert.throws(() => pass(end), /结束/);
  assert.throws(() => play(end, ["♣8"]), /结束/);
  assert.throws(() => applyAction(end, 2, 0, { type: "say", text: "等等" }), /结束/);
});

test("顺子仅有从 45678 至 QKA23 的九个窗口，同花顺不会再算作顺子或同花", () => {
  for (let start = 0; start < 9; start++) {
    const line = points.slice(start, start + 5);
    for (const flush of [true, false]) {
      const cards = line.map((point, i) => (flush || i ? "♥" : "♣") + point);
      const table = board([cards, ["♦4"], ["♦5"]]);
      const type = flush ? "同花顺" : "顺子";
      assert.equal(play(table, cards.toReversed()).target?.handType, type);
      assert.deepEqual([...legalPlays(table, { cards })], [{ cards, handType: type }]);
    }
  }
});

test("非法张数、非本人手牌、重复实体、散牌、绕回 4 和四带一均不能出", () => {
  const hand = ["♦4", "♣4", "♥4", "♠4", "♦5", "♥6", "♣7", "♠8", "♠9", "♣3", "♥2"];
  const table = board([hand, ["♠Q"], ["♦10"]]);
  for (const cards of [
    [],
    ["♠Q"],
    ["♦4", "♦4"],
    ["♦4", "♦5"],
    ["♦4", "♣4", "♦5"],
    ["♦4", "♦5", "♥6", "♣7"],
    ["♦4", "♣4", "♥4", "♠4", "♦5"],
    ["♥2", "♣3", "♦4", "♦5", "♥6"],
    ["♦4", "♦5", "♥6", "♣7", "♠8", "♠9"],
  ]) {
    assert.throws(() => play(table, cards));
    assert.deepEqual([...legalPlays(table, { cards })], []);
  }
  assert.deepEqual(table.events, []);
});

const examples: Record<HandType, Card[]> = {
  单张: ["♦8"],
  对子: ["♦9", "♣9"],
  三张: ["♦10", "♣10", "♥10"],
  顺子: ["♦4", "♠5", "♦6", "♣7", "♠8"],
  同花: ["♥4", "♥5", "♥7", "♥9", "♥J"],
  三带二: ["♦Q", "♣Q", "♥Q", "♠3", "♥3"],
  炸弹: ["♦2", "♣2", "♥2", "♠2"],
  同花顺: ["♠9", "♠10", "♠J", "♠Q", "♠K"],
  王炸: ["小王", "大王"],
};

test("所有牌型的跨型比较、并列不可压、炸弹与同花顺独立开关、王炸与同花顺互换", () => {
  const kinds = Object.keys(examples) as HandType[];
  for (const [bombBeatsSmall, straightFlushBeatsSmall, rocketBeatsStraightFlush] of [
    [true, true, true],
    [true, false, false],
    [false, true, false],
    [false, false, true],
  ]) {
    const rules = { bombBeatsSmall, straightFlushBeatsSmall, rocketBeatsStraightFlush };
    const small = ["单张", "对子", "三张"];
    const five = ["顺子", "同花", "三带二"];
    const covers: Record<HandType, string[]> = {
      单张: [],
      对子: [],
      三张: [],
      顺子: [],
      同花: ["顺子"],
      三带二: ["顺子", "同花"],
      炸弹: [...five, ...(bombBeatsSmall ? small : [])],
      同花顺: [
        ...five,
        "炸弹",
        ...(straightFlushBeatsSmall ? small : []),
        ...(rocketBeatsStraightFlush ? [] : ["王炸"]),
      ],
      王炸: [...small, ...five, "炸弹", ...(rocketBeatsStraightFlush ? ["同花顺"] : [])],
    };
    for (const previous of kinds) {
      for (const type of kinds) {
        const cards = examples[type];
        const table = play(
          board([[...examples[previous], "♦A"], cards, ["♠A"]], rules),
          examples[previous],
        );
        const wins = covers[type].includes(previous);
        assert.equal(
          [...legalPlays(table, { cards })].length,
          wins ? 1 : 0,
          `${type} 压 ${previous}`,
        );
        if (wins) {
          assert.equal(play(table, cards).target?.handType, type);
        } else {
          assert.throws(() => play(table, cards), /压不住/);
        }
      }
    }
  }
});

test("同型比较点数与花色，三带二忽略对子，同花可切换花色优先", () => {
  const ascending: [Card[], Card[]][] = [
    [["♣2"], ["♥2"]],
    [["♠3"], ["小王"]],
    [["小王"], ["大王"]],
    [
      ["♦4", "♥4"],
      ["♣4", "♠4"],
    ],
    [
      ["♥4", "♠4"],
      ["♦5", "♣5"],
    ],
    [
      ["♦K", "♥K", "♠K"],
      ["♦A", "♣A", "♥A"],
    ],
    [
      ["♠8", "♠9", "♠10", "♠J", "♦Q"],
      ["♦8", "♦9", "♦10", "♦J", "♣Q"],
    ],
    [
      ["♦4", "♦5", "♦7", "♦9", "♦J"],
      ["♥4", "♥5", "♥7", "♥9", "♥J"],
    ],
    [
      ["♦5", "♥5", "♠5", "♣3", "♠3"],
      ["♦6", "♥6", "♠6", "♦4", "♣4"],
    ],
    [
      ["♦K", "♣K", "♥K", "♠K"],
      ["♦A", "♣A", "♥A", "♠A"],
    ],
    [
      ["♣Q", "♣K", "♣A", "♣2", "♣3"],
      ["♥Q", "♥K", "♥A", "♥2", "♥3"],
    ],
  ];
  for (const [low, high] of ascending) {
    assert.equal(play(play(board([[...low, "♦2"], high, ["♦3"]]), low), high).winner, 1);
    assert.throws(() => play(play(board([[...high, "♦2"], low, ["♦3"]]), high), low), /压不住/);
  }
  const spades = ["♠4", "♠6", "♠7", "♠9", "♠J"];
  const diamonds = ["♦5", "♦6", "♦7", "♦9", "♦J"];
  const hands = [[...spades, "♠K"], diamonds, ["♦4"]];
  assert.equal(play(play(board(hands), spades), diamonds).winner, 1);
  assert.throws(
    () => play(play(board(hands, { flushSuitFirst: true }), spades), diamonds),
    /压不住/,
  );
});

test("声明只检查本手，接受替代他人或未打出的牌，替代后同点并列不奖励王", () => {
  const cards = ["♦8", "♣8", "小王", "♥9", "♠9"];
  const hands = [[...cards, "♣10"], ["♥8", "♠8", "大王", "♣3", "♠3"], ["♠7"]];
  const table = board(hands);
  const next = play(table, cards, { 小王: "♥8" });
  assert.equal(next.target?.handType, "三带二");
  assert.throws(() => play(next, hands[1]!, { 大王: "♦8" }), /压不住/);
  assert.equal(play(table, ["♦8", "小王"], { 小王: "♣8" }).target?.handType, "对子");
  const changed = board([hands[0]!, ["♦5"], ["♦6"]]);
  assert.deepEqual([...legalPlays(table)], [...legalPlays(changed)]);
});

test("王必须逐张声明合法普通牌，不得与同手其他牌面冲突，禁用万能牌仍可单王和王炸", () => {
  const hand = ["♦8", "小王", "大王"];
  const table = board([hand, ["♦6"], ["♦5"]]);
  const invalid: (Wildcards | undefined)[] = [
    undefined,
    { 小王: "♣8" },
    { 小王: "♣8", 大王: "♣8" },
    { 小王: "♦8", 大王: "♥8" },
    { 小王: "♣8", 大王: "王" },
    { 小王: "♣8", 大王: "小王" },
    { 小王: "♣8", 大王: "♥8", "♦": "♠8" },
  ];
  for (const wildcards of invalid) {
    assert.throws(() => play(table, hand, wildcards));
  }
  assert.throws(() => play(table, ["小王"], { 小王: "♦4" }));
  assert.throws(() => play(table, ["小王", "大王"], { 小王: "♦4", 大王: "♣4" }));
  assert.throws(() => play(table, ["♦8"], { 小王: "♦4" }));
  const fixed = board(table.hands, { wild: false });
  assert.throws(() => play(fixed, ["♦8", "大王"], { 大王: "♣8" }), /王炸/);
  assert.deepEqual(
    [...legalPlays(fixed)].map((item) => item.handType),
    ["单张", "单张", "单张", "王炸"],
  );
});

test("全部双王声明与逐对穷举结果一致，同花顺和双王对调只统计一次", () => {
  const cases: [Card[], number][] = [
    [["♦8"], 3],
    [["♦8", "♣8"], 1],
    [["♦8", "♣8", "♥8"], 72],
    [["♦8", "♣8", "♥9"], 9],
    [["♦6", "♦7", "♦8"], 90],
    [["♦6", "♠7", "♦8"], 48],
    [["♦4", "♣6", "♠8"], 16],
    [["♦4", "♦7", "♦K"], 45],
    [["♦A", "♠2", "♣3"], 16],
    [["♦K", "♠3", "♦4"], 0],
  ];
  for (const [natural, count] of cases) {
    const cards = [...natural, "小王", "大王"];
    const table = board([cards, ["♣J"], ["♠J"]]);
    const expected = [];
    for (const [i, low] of deck.entries()) {
      for (const high of deck.slice(i + 1)) {
        const wildcards = { 小王: low, 大王: high };
        try {
          const { handType } = play(table, cards, wildcards).target!;
          expected.push({ cards, wildcards, handType });
        } catch (error) {
          assert.match((error as Error).message, /重复牌面|不能组成/);
        }
      }
    }
    assert.equal(expected.length, count);
    assert.deepEqual([...legalPlays(table, { cards: cards.toReversed() })], expected);
  }
});

test("按牌型、实体牌和部分声明查询，双王可按指定身份对调", () => {
  const cards = ["♦6", "♦7", "♦8", "小王", "大王"];
  const table = board([[...cards, "♣5"], ["♣J"], ["♠J"]]);
  const flushes = [...legalPlays(table, { cards, handType: "同花" })];
  assert.equal(flushes.length, 42);
  assert.equal([...legalPlays(table, { cards, handType: "顺子" })].length, 45);
  const straights = [...legalPlays(table, { handType: "同花顺", wildcards: { 大王: "♦5" } })];
  assert.deepEqual(
    straights.map((item) => item.wildcards),
    [
      { 小王: "♦4", 大王: "♦5" },
      { 小王: "♦9", 大王: "♦5" },
    ],
  );
  const selected = [...legalPlays(table, { cards, wildcards: { 大王: "♦5", 小王: "♦9" } })];
  assert.deepEqual(selected, [straights[1]]);
  assert.deepEqual([...legalPlays(table, { cards, wildcards: { 小王: "♦7" } })], []);
  assert.deepEqual([...legalPlays(table, { cards: [], handType: "顺子" })], []);
});

test("十八张含双王时完整枚举，每条提示均可原样提交，调用方改动提示不影响牌桌", () => {
  const hand = [...points.map((point) => "♦" + point), "♥4", "♥5", "♥6", "小王", "大王"].sort(
    compareCards,
  );
  const table = board([hand, ["♣J"], ["♠J"]]);
  const saved = structuredClone(table);
  const counts = new Map<HandType, number>();
  for (const hint of legalPlays(table)) {
    const next = play(table, hint.cards, hint.wildcards);
    assert.equal(next.target?.handType, hint.handType);
    assert.equal(next.hands[0]!.length, hand.length - hint.cards.length);
    hint.cards.pop();
    counts.set(hint.handType, (counts.get(hint.handType) ?? 0) + 1);
  }
  // 独立核对方式：枚举普通牌的成牌组合，按手里缺 0、1、2 张分别计算双王替换方式。
  // 例如 13 个方片里的 1287 种五张组合，每种都能用 1 + 2×5 + 10 种方式打出。
  assert.deepEqual(Object.fromEntries(counts), {
    单张: 18,
    对子: 99,
    三张: 60,
    顺子: 2718,
    同花: 26882,
    三带二: 402,
    炸弹: 3,
    同花顺: 190,
    王炸: 1,
  });
  assert.deepEqual(table, saved);
});

test("固定随机种子模拟三人和四人整局，逐步核对出牌权、剩余张数和牌的唯一归属", () => {
  let seed = 20261219;
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  for (let round = 0; round < 32; round++) {
    const count = 3 + (round % 2);
    const rules = {
      ...defaultRules,
      jokers: Boolean(round & 2),
      reentry: Boolean(round & 4),
      requireDiamondFour: Boolean(round & 8),
      clockwise: Boolean(round & 16),
    };
    let table = deal(count, rules, random);
    assert.ok(table.hands[table.turn!]!.includes("♦4"));
    const played: Card[] = [];
    while (table.turn !== null) {
      const seat = table.turn;
      const before = table.hands[seat]!.length;
      let choice;
      for (const candidate of legalPlays(table)) {
        choice = candidate;
        if (random() < 0.2) {
          break;
        }
      }
      if (choice && (!table.target || random() < 0.75)) {
        table = play(table, choice.cards, choice.wildcards);
        played.push(...choice.cards);
        assert.equal(table.hands[seat]!.length, before - choice.cards.length);
      } else {
        assert.ok(table.target);
        table = pass(table);
        assert.equal(table.hands[seat]!.length, before);
      }
      const last = table.events.at(-1)!;
      assert.equal(last.seat, seat);
      assert.equal(last.seq, table.turnId);
      assert.equal(last.seq, table.events.length);
      assert.deepEqual(
        [...table.hands.flat(), ...played].sort(compareCards),
        rules.jokers ? [...deck, "小王", "大王"] : deck,
      );
    }
    assert.equal(table.hands.filter((hand) => !hand.length).length, 1);
    assert.equal(
      table.winner,
      table.hands.findIndex((hand) => !hand.length),
    );
    assert.equal(table.winner, table.events.at(-1)!.seat);
  }
});

import { useMemo, useState } from "react";
import type { HandType, Play, PokerGame } from "../domain.ts";
import { jokers, ordinaryCards } from "../rules/hands.ts";
import { legalPlays } from "../rules/index.ts";
import type { Selection } from "./poker-table.tsx";
import { formatPlay } from "./playing-card.tsx";

// 只对当前机会枚举。期间聊天不会改变合法牌，按需逐页查看全部声明。
export function Suggestions({
  game,
  selection,
  declare,
  choose,
}: {
  game: PokerGame;
  selection: Selection;
  declare: boolean;
  choose: (play: Play) => void;
}) {
  const [turn] = useState(game.table);
  const [narrow, filter] = useState(declare);
  const cards = narrow && selection.cards.length ? selection.cards : undefined;
  const [wildcards, change] = useState<Record<string, string>>({});
  const kings =
    turn.rules.jokers && turn.rules.wild
      ? jokers.filter((king) => turn.hands[turn.turn!]!.includes(king))
      : [];
  const groups = useMemo(
    () => Map.groupBy(legalPlays(turn, { cards, wildcards }), (p) => p.handType),
    [turn, cards, wildcards],
  );
  const [type, open] = useState<HandType>();
  const plays = type && groups.get(type);
  const key = [type, cards?.join(), ...Object.values(wildcards)].join("/");
  if (plays) {
    return <PlayList key={key} plays={plays} choose={choose} onBack={() => open(undefined)} />;
  }
  return (
    <>
      <div className="poker-options">
        {declare ? (
          <p>{selection.cards.join(" ")} · 请确认替代牌面，选好后再点「出牌」。</p>
        ) : (
          <label>
            <input
              type="checkbox"
              checked={!!cards}
              disabled={!selection.cards.length}
              onChange={(e) => {
                filter(e.target.checked);
                open(undefined);
              }}
            />
            只看当前选牌
          </label>
        )}
      </div>
      {kings.length !== 0 && (
        <div className="poker-options poker-wild">
          {kings.map((king) => (
            <label key={king}>
              {king}
              <select
                aria-label={king + "替代牌"}
                value={wildcards[king] ?? ""}
                onChange={(e) => {
                  const next = { ...wildcards };
                  if (e.target.value) {
                    next[king] = e.target.value;
                  } else {
                    delete next[king];
                  }
                  change(next);
                  open(undefined);
                }}
              >
                <option value="">不限</option>
                {ordinaryCards.map((card) => (
                  <option key={card}>{card}</option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}
      <div className="poker-scroll poker-picks">
        {groups.size === 0 && (
          <p>
            {Object.keys(wildcards).length
              ? "没有符合这些替代条件的出法。"
              : cards
                ? "这些牌当前不能打出，请重新选牌。"
                : "没有能压住的牌，可以过牌。"}
          </p>
        )}
        {Array.from(groups, ([name, items]) => (
          <section key={name}>
            <button type="button" onClick={() => open(name)}>
              <strong>{name}</strong>
              <span>{items.length} 种 ›</span>
            </button>
            <button type="button" onClick={() => choose(items[0]!)}>
              <span>{formatPlay(items[0]!)}</span>
              <b>{declare ? "确认" : "选用"}</b>
            </button>
          </section>
        ))}
      </div>
    </>
  );
}

const pageSize = 24;
function PlayList({
  plays,
  choose,
  onBack,
}: {
  plays: Play[];
  choose: (play: Play) => void;
  onBack: () => void;
}) {
  const [page, go] = useState(0);
  const pages = Math.ceil(plays.length / pageSize);
  return (
    <>
      <div className="poker-options">
        <button type="button" onClick={onBack}>
          ‹ 全部牌型
        </button>
        <strong>
          {plays[0]!.handType} · {plays.length} 种
        </strong>
      </div>
      <div key={page} className="poker-scroll poker-picks">
        {plays.slice(page * pageSize, (page + 1) * pageSize).map((play) => {
          const name = formatPlay(play);
          return (
            <button type="button" key={name} onClick={() => choose(play)}>
              {name}
              <b>选用</b>
            </button>
          );
        })}
      </div>
      {pages > 1 && (
        <div className="poker-options">
          <button type="button" disabled={page === 0} onClick={() => go(page - 1)}>
            上一页
          </button>
          <span>
            {page + 1} / {pages}
          </span>
          <button type="button" disabled={page === pages - 1} onClick={() => go(page + 1)}>
            下一页
          </button>
        </div>
      )}
    </>
  );
}

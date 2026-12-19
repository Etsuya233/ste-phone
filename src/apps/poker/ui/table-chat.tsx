import { useLayoutEffect, useRef, useState } from "react";
import type { PokerGame, TableEvent } from "../domain.ts";
import { formatPlay, PlayedHand, SeatAvatar } from "./playing-card.tsx";
import { rounds } from "./rounds.ts";

function eventText(event: TableEvent) {
  switch (event.type) {
    case "say":
      return event.text;
    case "skip_turn":
      return event.cleared ? "过牌 · 清台" : "过牌";
    case "play_cards":
      return `${event.handType} ${formatPlay(event)} ${event.remaining ? `余 ${event.remaining} 张` : "获胜"}`;
  }
}

export function TableChat({
  focusSeq,
  game,
  active,
  draft,
  write,
  submit,
}: {
  focusSeq?: number;
  game: PokerGame;
  active: boolean;
  draft: string;
  write: (s: string) => void;
  submit: () => void;
}) {
  const { players, table, human, mode } = game;
  const log = useRef<HTMLDivElement>(null);
  const [following, follow] = useState(!focusSeq);
  const latest = table.events.at(-1);
  useLayoutEffect(() => {
    if (!focusSeq) {
      return;
    }
    const feed = log.current!;
    const entry = feed.querySelector(`[data-seq="${focusSeq}"]`)!;
    feed.scrollTop += entry.getBoundingClientRect().top - feed.getBoundingClientRect().top - 12;
    follow(feed.scrollHeight - feed.scrollTop - feed.clientHeight < 16);
  }, [focusSeq]);
  useLayoutEffect(() => {
    if (active && following) {
      log.current!.scrollTop = log.current!.scrollHeight;
    }
  }, [latest, active, following]);
  return (
    <>
      <div
        className="poker-scroll poker-feed"
        ref={log}
        role="log"
        onScroll={(e) => {
          const el = e.currentTarget;
          follow(el.scrollHeight - el.scrollTop - el.clientHeight < 16);
        }}
      >
        {table.events.length === 0 && <p>牌局开始，等待首手出牌。</p>}
        {table.events.map((event) => {
          const person = players[event.seat]!;
          return (
            <div
              key={event.seq}
              className="poker-entry"
              data-seq={event.seq}
              data-focus={event.seq === focusSeq}
              data-say={event.type === "say"}
              data-own={human === event.seat}
            >
              {event.type === "say" && <SeatAvatar person={person} seat={event.seat} />}
              <div>
                <small>
                  {event.seat + 1} · {person.name}
                  {event.seat === human ? "（我）" : ""}
                </small>
                <p>{eventText(event)}</p>
              </div>
            </div>
          );
        })}
      </div>
      {!following && (
        <button type="button" className="poker-jump" onClick={() => follow(true)}>
          最新消息 ↓
        </button>
      )}
      {human !== null && mode !== "finished" && (
        <form
          className="poker-compose"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
            follow(true);
          }}
        >
          <input
            value={draft}
            aria-label="发言"
            placeholder={mode === "paused" ? "已暂停，继续后可发送" : "和大家聊聊…"}
            onChange={(e) => write(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && e.nativeEvent.isComposing) {
                e.preventDefault();
              }
            }}
          />
          <button
            type="submit"
            className="poker-primary"
            disabled={!draft.trim() || mode !== "running"}
          >
            发送
          </button>
        </form>
      )}
    </>
  );
}

export function RoundHistory({ game }: { game: PokerGame }) {
  const history = rounds(game.table.events);
  return (
    <div className="poker-scroll poker-history">
      {!history.length && <p>等待首手出牌。</p>}
      {history.toReversed().map((round, index) => (
        <section key={round[0]!.seq}>
          <h3>第 {history.length - index} 轮</h3>
          {round.map((move) => (
            <div key={move.seq}>
              <span>
                {move.seat + 1} · {game.players[move.seat]!.name}
              </span>
              {move.type === "play_cards" ? (
                <>
                  <PlayedHand play={move} />
                  <strong>
                    {move.handType}
                    {move.remaining === 0 && " · 获胜"}
                  </strong>
                </>
              ) : (
                <small>{move.cleared ? "过牌 · 清台" : "过牌"}</small>
              )}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

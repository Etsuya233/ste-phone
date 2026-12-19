import { useLayoutEffect, useRef, useState } from "react";
import type { PokerGame, TableEvent } from "../domain.ts";
import { formatPlay, SeatAvatar } from "./playing-card.tsx";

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
  game,
  active,
  draft,
  write,
  submit,
}: {
  game: PokerGame;
  active: boolean;
  draft: string;
  write: (s: string) => void;
  submit: () => void;
}) {
  const { players, table, human, mode } = game;
  const log = useRef<HTMLDivElement>(null);
  const [following, follow] = useState(true);
  const latest = table.events.at(-1);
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

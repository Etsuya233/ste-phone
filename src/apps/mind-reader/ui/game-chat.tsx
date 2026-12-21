import { useLayoutEffect, useRef } from "react";
import { NavBar, Page } from "../../../frontend/foundation/foundation.tsx";
import { inspectGame } from "../mind-reader.ts";
import { GameInfo, outcome, type GamePageProps } from "./game-page.tsx";
import { isPlayerEvent, type GameEvent, type Game } from "../game-records.ts";

const noteLabels: Partial<Record<GameEvent["type"], string>> = {
  chat: "闲聊",
  answer: "回答",
  verdict: "判定",
};

export function GameClues({ state, navigation }: GamePageProps) {
  const game = state.game!;
  const board = inspectGame(game);
  const events = game.events.filter((e) =>
    ["chat", "answer", "verdict", "guess", "question"].includes(e.type),
  );
  return (
    <Page
      className="games reader games-clues-page"
      navBar={<NavBar title="推理手记" back={{ label: "读心术", onClick: navigation.pop }} />}
    >
      <div className="games-clues">
        <header className="games-clues-head">
          <span className="games-clues-kicker">本局线索</span>
          <GameInfo game={game} />
          <div className="games-clues-tally">
            <span>
              提问 <b>{board.questions}</b>
            </span>
            <i aria-hidden="true">·</i>
            <span>
              猜测 <b>{board.guesses}</b>
            </span>
          </div>
          {game.result && (
            <div className="games-clues-verdict" data-outcome={game.result}>
              <strong>{outcome[game.result]}</strong>
              {game.secret && (
                <span>
                  答案是 <b>{game.secret}</b>
                </span>
              )}
            </div>
          )}
        </header>
        {events.length ? (
          <ClueNotes events={events} />
        ) : (
          <p className="games-clues-empty">还没有线索。</p>
        )}
      </div>
    </Page>
  );
}

function ClueNotes({ events }: { events: readonly GameEvent[] }) {
  const counts = { question: 0, guess: 0 };
  return (
    <ol className="games-notes">
      {events.map((event, i) => {
        let label = noteLabels[event.type] ?? event.type;
        if (event.type === "question") {
          counts.question++;
          label = `第 ${counts.question} 问`;
        } else if (event.type === "guess") {
          counts.guess++;
          label = `第 ${counts.guess} 猜`;
        }
        const tone =
          event.type === "verdict" ? (event.text === "猜对了" ? "caught" : "missed") : event.type;
        return (
          <li key={i} className={isPlayerEvent(event) ? "games-mine" : undefined} data-tone={tone}>
            <span className="games-notes-tag">{label}</span>
            <p>{event.text}</p>
          </li>
        );
      })}
    </ol>
  );
}

export function GameChat({
  game,
  active,
  onReview,
}: {
  game: Game;
  active: boolean;
  onReview: () => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const messages = game.events.filter((e) =>
    ["say", "thought", "requestHint", "chat"].includes(e.type),
  );
  useLayoutEffect(() => {
    const container = list.current!;
    if (active) {
      container.scrollTop = container.scrollHeight;
    }
  }, [active, messages.length]);
  return (
    <section className="games-chat">
      <div className="games-heading">
        <h3>对话</h3>
        <button type="button" className="games-clue-link" onClick={onReview}>
          查看线索
        </button>
      </div>
      <div className="games-chat-log" ref={list} role="log" aria-label="对话">
        {messages.length ? <ChatBubbles events={messages} /> : <span>可以随时和搭档聊天。</span>}
      </div>
    </section>
  );
}

function ChatBubbles({ events }: { events: readonly GameEvent[] }) {
  return (
    <div className="games-chat-messages">
      {events.map((event, i) => (
        <p
          key={i}
          className={isPlayerEvent(event) ? "games-mine" : undefined}
          data-type={event.type}
        >
          {event.type === "thought" && (
            <svg
              role="img"
              aria-label="内心独白"
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
            >
              <path d="M7 16a5 5 0 0 1-1-9.9 6 6 0 0 1 11.3.2A5 5 0 0 1 17 16Z" />
              <circle cx="6" cy="20" r="1.4" />
            </svg>
          )}
          {event.type === "requestHint" && <b>求提示</b>}
          {event.text}
        </p>
      ))}
    </div>
  );
}

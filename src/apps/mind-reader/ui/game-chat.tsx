import { useLayoutEffect, useRef } from "react";
import { Button, NavBar, Page } from "../../../frontend/foundation/foundation.tsx";
import { GameInfo, outcome, type GamePageProps } from "./game-page.tsx";
import { isPlayerEvent, type GameEvent, type Game } from "../game-records.ts";

export function GameClues({ state, navigation }: GamePageProps) {
  const game = state.game!;
  const events = game.events.filter((e) =>
    ["chat", "answer", "verdict", "guess", "question"].includes(e.type),
  );
  return (
    <Page
      className="games"
      navBar={<NavBar title="本局线索" back={{ label: "读心术", onClick: navigation.pop }} />}
    >
      <div className="games-lobby">
        <GameInfo game={game} />
        {game.result && (
          <h3>
            {outcome[game.result]}
            {game.secret && " · 答案是" + game.secret}
          </h3>
        )}
        {events.length ? <Transcript events={events} /> : <p>还没有线索。</p>}
      </div>
    </Page>
  );
}

const labels: Partial<Record<GameEvent["type"], string>> = {
  question: "提问",
  guess: "猜测",
  verdict: "判定",
  answer: "回答",
  requestHint: "求提示",
  expression: "表情",
};

function Transcript({ events }: { events: readonly GameEvent[] }) {
  return (
    <div className="games-transcript">
      {events.map((event, i) => {
        const { type, text } = event;
        return (
          <p key={i} className={isPlayerEvent(event) ? "games-mine" : undefined}>
            {labels[type] && <b>{labels[type]}</b>}
            {text}
          </p>
        );
      })}
    </div>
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
  const messages = game.events.filter((e) => ["say", "requestHint", "chat"].includes(e.type));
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
        <Button onClick={onReview}>查看线索</Button>
      </div>
      <div className="games-chat-log" ref={list} role="log" aria-label="对话">
        {messages.length ? <Transcript events={messages} /> : <span>可以随时和搭档聊天。</span>}
      </div>
    </section>
  );
}

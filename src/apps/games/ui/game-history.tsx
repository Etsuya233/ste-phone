import { useLayoutEffect, useRef } from "react";
import { Button, NavBar, Page } from "../../../frontend/foundation/foundation.tsx";
import { GameAvatar } from "./game-art.tsx";
import { GameInfo, outcome, type GamePageProps } from "./game-page.tsx";
import type { GameEvent, Game } from "../game-records.ts";

export function GameHistory({ state, navigation }: GamePageProps) {
  const games = state.games.filter((game) => game.result);
  return (
    <Page
      className="games"
      navBar={<NavBar title="对局记录" back={{ label: "游戏室", onClick: navigation.pop }} />}
    >
      <div className="games-lobby">
        {games.length ? <h3>读心术 · 共 {games.length} 局</h3> : <p>对局结束后会显示在这里。</p>}
        {games.map((game) => (
          <button
            type="button"
            className="games-row"
            key={game.id}
            onClick={() => navigation.push({ page: "review", id: game.id })}
          >
            <GameAvatar person={game.partner} />
            <GameInfo game={game} />
            <b>{outcome[game.result!]}</b>
          </button>
        ))}
      </div>
    </Page>
  );
}

export function GameReview({
  state,
  navigation,
  id,
  clues,
}: GamePageProps & { id: string; clues: boolean }) {
  const game = state.games.find((g) => g.id === id);
  const events = game?.events.filter(
    (e) => !clues || ["chat", "answer", "verdict", "guess", "question"].includes(e.type),
  );
  return (
    <Page
      className="games"
      navBar={
        <NavBar
          title={clues ? "本局线索" : "对局回顾"}
          back={{ label: clues ? "读心术" : "记录", onClick: navigation.pop }}
        />
      }
    >
      {game && (
        <div className="games-lobby">
          <GameInfo game={game} />
          {!clues && state.activity.some((run) => run.gameId === id) && (
            <Button onClick={() => navigation.push({ page: "activity", id })}>
              查看 Agent 活动
            </Button>
          )}
          {game.result && (
            <h3>
              {outcome[game.result]}
              {game.secret && " · 答案是" + game.secret}
            </h3>
          )}
          {events?.length ? <Transcript events={events} /> : <p>还没有线索。</p>}
        </div>
      )}
    </Page>
  );
}

const labels = {
  question: "提问",
  guess: "猜测",
  verdict: "判定",
  answer: "回答",
  requestHint: "求提示",
  say: "",
  chat: "",
  expression: "表情",
};

export function Transcript({ events }: { events: readonly GameEvent[] }) {
  return (
    <div className="games-transcript">
      {events.map(({ type, text }, i) => {
        const mine = ["chat", "verdict", "answer"].includes(type);
        return (
          <p key={i} className={mine ? "games-mine" : undefined}>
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

import { useState } from "react";
import {
  Alert,
  Button,
  NavBar,
  NavBarActionGroup,
  Page,
  Toolbar,
} from "../../../frontend/foundation/foundation.tsx";
import { inspectGame, maxQuestions, maxGuesses, type Board } from "../mind-reader.ts";
import type { Game } from "../game-records.ts";
import { GameAvatar, Life } from "./game-art.tsx";
import { GameComposer } from "./game-composer.tsx";
import { GameNotice, outcome, type GamePageProps } from "./game-page.tsx";
import { GameActivityButton } from "./game-activity.tsx";
import { GameChat } from "./game-history.tsx";

export function MindReader({ id, ...props }: GamePageProps & { id: string }) {
  const { state, service, navigation } = props;
  const [confirm, setConfirm] = useState(false);
  const game = state.games.find((g) => g.id === id);
  const board = game && inspectGame(game);
  const disabled = state.phase === "loading" || state.phase === "saving";
  const showAlert = confirm && game && !game.result;
  const navBar = (
    <NavBar
      title="读心术"
      back={{ label: "游戏室", onClick: navigation.pop }}
      right={
        game && (
          <NavBarActionGroup label="对局操作">
            <GameActivityButton navigation={navigation} />
            {!game.result && (
              <Button disabled={disabled} onClick={() => setConfirm(true)}>
                认输
              </Button>
            )}
          </NavBarActionGroup>
        )
      }
    />
  );
  if (!game || !board) {
    return (
      <Page className="games" navBar={navBar}>
        <GameNotice service={service} state={state} />
        {disabled && <p role="status">正在开局…</p>}
      </Page>
    );
  }
  const question = board.pending?.type === "question" ? board.questions : undefined;
  const footer =
    game.result || !state.models.selected ? (
      <Toolbar variant="action">
        <Button variant="filled" className="games-start" onClick={navigation.pop}>
          {game.result ? "返回游戏室" : "返回游戏室选择 API"}
        </Button>
      </Toolbar>
    ) : (
      <GameComposer service={service} question={question} disabled={disabled} />
    );
  return (
    <>
      <Page className="games" navBar={navBar} footer={footer} inert={!!showAlert}>
        <div className="games-board">
          <Stage
            {...props}
            game={game}
            board={board}
            disabled={disabled || !state.models.selected}
          />
          <GameNotice service={service} state={state} />
          <GameChat
            game={game}
            active={navigation.current}
            onReview={() => navigation.push({ page: "clues", id })}
          />
        </div>
      </Page>
      {showAlert && (
        <Alert
          active={navigation.current}
          title="确认认输？"
          onDismiss={() => setConfirm(false)}
          actions={[
            { label: "取消", onClick: () => setConfirm(false) },
            {
              label: "认输",
              destructive: true,
              disabled,
              onClick: () => {
                setConfirm(false);
                service.resign();
              },
            },
          ]}
        >
          本局会立即结束，并记入对局记录。
        </Alert>
      )}
    </>
  );
}

function Stage({
  state,
  service,
  game,
  board,
  disabled,
}: GamePageProps & { game: Game; board: Board; disabled: boolean }) {
  const { pending, questions, guesses, expression } = board;
  const { phase } = state;
  const busy = phase === "thinking" || phase === "playing";
  const guessing = pending?.type === "guess";
  const remaining = maxGuesses - guesses;
  const status =
    phase === "thinking"
      ? "正在思考…"
      : phase === "playing"
        ? "正在回应…"
        : phase === "saving"
          ? "正在保存…"
          : expression;
  const choices = guessing ? ["猜对了", "猜错了"] : ["是", "否", "不确定", "部分符合"];
  return (
    <>
      <section className="games-stage" aria-live="polite">
        <div className="games-progress">
          <span>{game.category}</span>
          <span>
            提问 {questions} / {maxQuestions}
          </span>
          <span aria-label={"剩余猜测 " + remaining + " 次"}>
            {Array.from({ length: maxGuesses }, (_, i) => (
              <Life key={i} used={i >= remaining} />
            ))}
          </span>
        </div>
        <div className="games-person">
          <GameAvatar person={game.partner} />
          <div>
            <strong>{game.partner.name}</strong>
            <span>{status}</span>
          </div>
          {(busy || state.wakeScheduled) && (
            <Button onClick={() => service.stop()}>{busy ? "停止" : "取消提醒"}</Button>
          )}
        </div>
        {game.result ? (
          <div className="games-prompt games-guess">
            <strong>{outcome[game.result]}</strong>
            {game.secret && <span>封存答案 · {game.secret}</span>}
          </div>
        ) : pending ? (
          <div
            key={guesses + "-" + questions}
            className={guessing ? "games-prompt games-guess" : "games-prompt"}
          >
            {guessing && <span>我的答案是</span>}
            <strong>{pending.text}</strong>
          </div>
        ) : null}
      </section>
      {!game.result && pending && (
        <div className="games-grid" role="group" aria-label={guessing ? "判定猜测" : "快捷回答"}>
          {choices.map((text) => (
            <button
              key={text}
              type="button"
              disabled={disabled}
              onClick={() => service.send({ type: guessing ? "verdict" : "answer", text })}
            >
              {text}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

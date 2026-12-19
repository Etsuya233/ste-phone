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
import { Oracle, GameAvatar, Life } from "./game-art.tsx";
import { GameComposer } from "./game-composer.tsx";
import { GameNotice, outcome, type GamePageProps } from "./game-page.tsx";
import { AgentActivityButton } from "../../../frontend/agent/agent-history.tsx";
import { GameChat } from "./game-chat.tsx";

export function MindReader(props: GamePageProps) {
  const { state, service, navigation } = props;
  const [confirm, setConfirm] = useState(false);
  const game = state.game!;
  const board = inspectGame(game);
  const showAlert = confirm && !game.result;
  const canReplay =
    state.models.selected &&
    state.people.some((p) => p.id === game.partner.id) &&
    state.people.some((p) => p.id === game.player.id);
  const navBar = (
    <NavBar
      title="读心术"
      back={{ label: "大厅", onClick: navigation.pop }}
      right={
        <NavBarActionGroup label="对局操作">
          <AgentActivityButton onClick={() => navigation.push({ page: "activity" })} />
          {game.result && canReplay && (
            <Button
              onClick={() => {
                service.start({
                  playerId: game.player.id,
                  partnerId: game.partner.id,
                  category: game.category,
                });
              }}
            >
              再来一局
            </Button>
          )}
          {!game.result && <Button onClick={() => setConfirm(true)}>认输</Button>}
        </NavBarActionGroup>
      }
    />
  );
  const question = board.pending?.type === "question" ? board.questions : undefined;
  const footer = state.models.selected ? (
    <GameComposer
      key={game.createdAt}
      service={service}
      question={question}
      chatMode={state.chatMode}
    />
  ) : (
    <Toolbar variant="action">
      <Button variant="filled" className="games-start" onClick={navigation.pop}>
        返回大厅选择 API
      </Button>
    </Toolbar>
  );
  return (
    <>
      <Page className="games reader" navBar={navBar} footer={footer} inert={!!showAlert}>
        <div className="games-board">
          <Stage {...props} game={game} board={board} disabled={!state.models.selected} />
          <GameNotice service={service} state={state} />
          <GameChat
            game={game}
            active={navigation.current}
            onReview={() => navigation.push({ page: "clues" })}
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
              onClick: () => {
                setConfirm(false);
                service.send({ type: "playerResign" });
              },
            },
          ]}
        >
          本局会立即结束，之后仍可聊天。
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
  const busy = phase === "thinking";
  const guessing = pending?.type === "guess";
  const remaining = maxGuesses - guesses;
  const status = busy ? "正在思考…" : expression;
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
        <Oracle thinking={busy} />
        <div className="games-person">
          <GameAvatar person={game.partner} />
          <div>
            <strong>{game.partner.name}</strong>
            <span>{status}</span>
          </div>
          {busy && <Button onClick={() => service.stop()}>停止</Button>}
        </div>
        {game.result ? (
          <div className="games-prompt games-guess">
            <span>
              {questions} 个问题 · {guesses} 次猜测
            </span>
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
        ) : busy ? (
          <div className="games-prompt games-ponder" aria-label="等待提问">
            <i />
            <i />
            <i />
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

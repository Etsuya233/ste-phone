import { useRef, useState } from "react";
import {
  Alert,
  Button,
  NavBar,
  NavBarActionGroup,
  Page,
  Toolbar,
} from "../../../frontend/foundation/foundation.tsx";
import { inspectGame } from "../mind-reader.ts";
import { AgentActivityButton } from "../../../frontend/agent/agent-history.tsx";
import { GameComposer, type ComposerMode } from "./game-composer.tsx";
import { GameNotice, type GamePageProps } from "./game-page.tsx";
import { GameChat } from "./game-chat.tsx";
import { ReaderTable } from "./reader-table.tsx";

export function MindReader({ state, service, navigation }: GamePageProps) {
  const [confirm, setConfirm] = useState(false);
  const [composerMode, setComposerMode] = useState<ComposerMode>("chat");
  const [answerQuestion, setAnswerQuestion] = useState<number>();
  const composerInputRef = useRef<HTMLTextAreaElement>(null);
  const game = state.game!;
  const board = inspectGame(game);
  const currentQuestion = board.pending?.type === "question" ? board.questions : undefined;
  // 待答问题变化后退出自由回答模式，避免旧问题的回答发到新问题上。
  if (answerQuestion !== currentQuestion) {
    setAnswerQuestion(currentQuestion);
    if (composerMode === "answer") {
      setComposerMode("chat");
    }
  }
  const showAlert = confirm && !game.result;
  const canReplay = Boolean(
    state.models.selected &&
    state.people.some((p) => p.id === game.partner.id) &&
    state.people.some((p) => p.id === game.player.id),
  );

  function toggleFreeAnswer() {
    if (composerMode === "answer") {
      setComposerMode("chat");
      return;
    }
    setComposerMode("answer");
    composerInputRef.current?.focus();
  }

  function replyToHint() {
    setComposerMode("chat");
    composerInputRef.current?.focus();
  }

  const navBar = (
    <NavBar
      title="读心术"
      back={{ label: "大厅", onClick: navigation.pop }}
      right={
        <NavBarActionGroup label="对局操作">
          <AgentActivityButton onClick={() => navigation.push({ page: "activity" })} />
          {!game.result && (
            <Button className="games-resign" onClick={() => setConfirm(true)}>
              认输
            </Button>
          )}
        </NavBarActionGroup>
      }
    />
  );
  const footer = state.models.selected ? (
    <GameComposer
      key={game.createdAt}
      service={service}
      question={currentQuestion}
      mode={composerMode}
      onModeChange={setComposerMode}
      busy={state.phase === "thinking" && !game.result}
      inputRef={composerInputRef}
    />
  ) : (
    <Toolbar variant="action">
      <Button
        variant="filled"
        className="games-start"
        onClick={() => navigation.push({ page: "settings" })}
      >
        前往设置选择 API
      </Button>
    </Toolbar>
  );
  return (
    <>
      <Page
        lightStatusBar
        className="games reader games-play-page"
        navBar={navBar}
        footer={footer}
        inert={!!showAlert}
      >
        <div className="games-board">
          <ReaderTable
            service={service}
            game={game}
            board={board}
            phase={state.phase}
            disabled={!state.models.selected}
            canReplay={canReplay}
            freeAnswerActive={composerMode === "answer"}
            onFreeAnswer={toggleFreeAnswer}
            onLobby={navigation.pop}
          />
          <GameNotice service={service} state={state} />
          <GameChat
            game={game}
            active={navigation.current}
            onReview={() => navigation.push({ page: "clues" })}
            onReplyHint={state.models.selected ? replyToHint : undefined}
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

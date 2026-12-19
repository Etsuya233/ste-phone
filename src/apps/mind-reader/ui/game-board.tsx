import { useState } from "react";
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
import { GameComposer } from "./game-composer.tsx";
import { GameNotice, type GamePageProps } from "./game-page.tsx";
import { GameChat } from "./game-chat.tsx";
import { ReaderTable } from "./reader-table.tsx";

export function MindReader({ state, service, navigation }: GamePageProps) {
  const [confirm, setConfirm] = useState(false);
  const game = state.game!;
  const board = inspectGame(game);
  const showAlert = confirm && !game.result;
  const canReplay = Boolean(
    state.models.selected &&
    state.people.some((p) => p.id === game.partner.id) &&
    state.people.some((p) => p.id === game.player.id),
  );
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
      question={board.pending?.type === "question" ? board.questions : undefined}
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
      <Page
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
            onLobby={navigation.pop}
          />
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

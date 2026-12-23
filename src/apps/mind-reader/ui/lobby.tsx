import { useState } from "react";
import {
  Alert,
  Button,
  Icon,
  NavBar,
  NavBarActionGroup,
  Page,
  Toolbar,
} from "../../../frontend/foundation/foundation.tsx";
import { AgentActivityButton } from "../../../frontend/agent/agent-history.tsx";
import { inspectGame, maxQuestions, maxGuesses } from "../mind-reader.ts";
import { categories, type Category, type Game } from "../game-records.ts";
import { Oracle, GameAvatar, Life } from "./game-art.tsx";
import { GameInfo, GameNotice, type GamePageProps } from "./game-page.tsx";
import { CategoryDeck, PartnerPicker, SecretLetter } from "./lobby-setup.tsx";

export function GamesLobby({
  service,
  state,
  navigation,
  onHome,
}: GamePageProps & { onHome: () => void }) {
  const [playerId, setPlayerId] = useState<string>();
  const [partnerId, setPartnerId] = useState<string>();
  const [category, setCategory] = useState<Category>(categories[0]);
  const [secret, setSecret] = useState("");
  const { game, people, phase } = state;
  const ongoing = game && !game.result;
  const player = people.find((p) => p.id === (playerId ?? game?.player.id)) ?? people[0];
  const partners = people.filter((p) => p.id !== player?.id);
  const partner = partners.find((p) => p.id === (partnerId ?? game?.partner.id)) ?? partners[0];
  const needsModel = !state.models.selected;

  function enterGame() {
    if (!ongoing && needsModel) {
      navigation.push({ page: "settings" });
      return;
    }
    if (!ongoing && player && partner) {
      service.start({
        playerId: player.id,
        partnerId: partner.id,
        category,
        secret: secret.trim() || undefined,
      });
      setSecret("");
    }
    navigation.push({ page: "play" });
  }
  const canStart =
    phase !== "loading" && !!(ongoing || needsModel || (partner && !state.rosterError));
  const actionLabel = ongoing
    ? state.models.selected
      ? "继续对局"
      : "查看对局"
    : needsModel
      ? "先选择 API"
      : "开始读心";
  return (
    <Page
      lightStatusBar
      className="games reader games-lobby-page"
      navBar={
        <NavBar
          title=""
          back={{ label: "主屏", onClick: onHome }}
          right={
            <NavBarActionGroup label="读心术操作">
              <AgentActivityButton onClick={() => navigation.push({ page: "activity" })} />
              <SettingsButton onClick={() => navigation.push({ page: "settings" })} />
            </NavBarActionGroup>
          }
        />
      }
      footer={
        <Toolbar variant="action">
          <Button variant="filled" className="games-start" disabled={!canStart} onClick={enterGame}>
            {actionLabel}
          </Button>
        </Toolbar>
      }
    >
      <div className="games-lobby">
        <MindReaderCover />
        {game?.result && (
          <button
            type="button"
            className="games-return"
            onClick={() => navigation.push({ page: "play" })}
          >
            <span className="games-return-mark" aria-hidden="true">
              ✦
            </span>
            <span className="games-return-copy">
              <small>上一局已落幕</small>
              <strong>回到与{game.partner.name}的对话</strong>
            </span>
            <span className="games-return-arrow" aria-hidden="true">
              ›
            </span>
          </button>
        )}
        <GameNotice state={state} service={service} />
        {phase === "loading" ? (
          <p className="games-loading" role="status">
            正在读取读心术…
          </p>
        ) : ongoing ? (
          <OngoingGame game={game} onResume={enterGame} />
        ) : player && partner ? (
          <div className="games-ritual">
            <PartnerPicker
              people={people}
              playerId={player.id}
              setPlayerId={setPlayerId}
              partners={partners}
              selected={partner}
              onSelect={setPartnerId}
              active={navigation.current}
            />
            <CategoryDeck category={category} onSelect={setCategory} />
            <SecretLetter value={secret} onChange={setSecret} />
          </div>
        ) : (
          !state.rosterError && <p className="games-empty">请先在资料中准备至少两位人物。</p>
        )}
        {game && <ClearGame service={service} active={navigation.current} />}
      </div>
    </Page>
  );
}

function SettingsButton({ onClick }: { onClick: () => void }) {
  return (
    <Button aria-label="读心术设置" title="读心术设置" onClick={onClick}>
      <Icon>
        <svg viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="3.2" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c0 .68.4 1.3 1.03 1.57.15.06.31.1.48.1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
        </svg>
      </Icon>
    </Button>
  );
}

function MindReaderCover() {
  return (
    <div className="games-hero">
      <div className="games-hero-oracle">
        <Oracle />
      </div>
      <h2>读心术</h2>
      <p>心里藏一个秘密，让 TA 来猜</p>
      <b>
        {maxQuestions} 问 · {maxGuesses} 次猜测
      </b>
    </div>
  );
}

function OngoingGame({ game, onResume }: { game: Game; onResume: () => void }) {
  const board = inspectGame(game);
  const remaining = maxGuesses - board.guesses;
  const preview = board.pending
    ? (board.pending.type === "guess" ? "猜测：" : `第 ${board.questions} 问：`) +
      board.pending.text
    : board.expression
      ? `搭档状态：${board.expression}`
      : "对局已就绪，点击继续";
  return (
    <button type="button" className="games-ongoing" onClick={onResume}>
      <div className="games-ongoing-head">
        <GameAvatar person={game.partner} />
        <GameInfo game={game} />
        <span className="games-ongoing-star" aria-hidden="true">
          ›
        </span>
      </div>
      <div className="games-ongoing-progress">
        <span className="games-ongoing-pill">
          提问 <b>{board.questions}</b> / {maxQuestions}
        </span>
        <span className="games-ongoing-hearts" role="img" aria-label={`剩余猜测 ${remaining} 次`}>
          {Array.from({ length: maxGuesses }, (_, i) => (
            <Life key={i} used={i >= remaining} />
          ))}
        </span>
      </div>
      <p className="games-ongoing-preview">{preview}</p>
    </button>
  );
}

function ClearGame({ service, active }: Pick<GamePageProps, "service"> & { active: boolean }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="games-clear-wrap">
      <Button variant="danger" className="games-clear" onClick={() => setConfirm(true)}>
        清除本局
      </Button>
      {confirm && (
        <Alert
          active={active}
          title="清除本局？"
          onDismiss={() => setConfirm(false)}
          actions={[
            { label: "取消", onClick: () => setConfirm(false) },
            { label: "清除", destructive: true, onClick: () => service.clearGame() },
          ]}
        >
          将删除本局的封存答案、对话和 Agent 记录，无法恢复。
        </Alert>
      )}
    </div>
  );
}

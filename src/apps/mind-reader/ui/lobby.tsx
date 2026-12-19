import { useState } from "react";
import { Alert, Button, NavBar, Page, Toolbar } from "../../../frontend/foundation/foundation.tsx";
import { AgentActivityButton } from "../../../frontend/agent/agent-history.tsx";
import { maxQuestions, maxGuesses } from "../mind-reader.ts";
import { categories, type Category, type Game } from "../game-records.ts";
import { Oracle, GameAvatar } from "./game-art.tsx";
import { GameInfo, GameNotice, type GamePageProps } from "./game-page.tsx";
import { Backstage, CategoryDeck, PartnerPicker, SecretLetter } from "./lobby-setup.tsx";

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

  function enterGame() {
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
  const ready =
    phase !== "loading" && !!(ongoing || (state.models.selected && partner && !state.rosterError));
  return (
    <Page
      className="games reader games-lobby-page"
      navBar={
        <NavBar
          title="✧  ✦  ✧"
          back={{ label: "主屏", onClick: onHome }}
          right={<AgentActivityButton onClick={() => navigation.push({ page: "activity" })} />}
        />
      }
      footer={
        <Toolbar variant="action">
          <Button variant="filled" className="games-start" disabled={!ready} onClick={enterGame}>
            {ongoing ? (state.models.selected ? "继续游戏" : "查看对局") : "开始游戏"}
          </Button>
        </Toolbar>
      }
    >
      <MindReaderCover />
      <div className="games-lobby">
        <Backstage state={state} service={service} />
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
              <strong>返回与{game.partner.name}的对话</strong>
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
          <>
            <h3 className="games-section-title">正在进行</h3>
            <OngoingGame game={game} />
          </>
        ) : player && partner ? (
          <>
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
          </>
        ) : (
          !state.rosterError && <p className="games-empty">请先在资料中准备至少两位人物。</p>
        )}
        {game && <ClearGame service={service} active={navigation.current} />}
      </div>
    </Page>
  );
}

function MindReaderCover() {
  return (
    <div className="games-hero">
      <div className="games-hero-copy">
        <span className="games-hero-kicker">星夜读心对局</span>
        <h2>读心术</h2>
        <p>
          想好一个秘密，
          <br />
          让搭档来猜。
        </p>
        <b>
          {maxQuestions} 个问题 · {maxGuesses} 次猜测
        </b>
      </div>
      <Oracle />
    </div>
  );
}

function OngoingGame({ game }: { game: Game }) {
  return (
    <div className="games-ongoing">
      <GameAvatar person={game.partner} />
      <GameInfo game={game} />
      <span className="games-ongoing-star" aria-hidden="true">
        ✦
      </span>
    </div>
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

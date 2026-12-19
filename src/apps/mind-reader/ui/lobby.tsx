import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Alert,
  Button,
  NavBar,
  Page,
  GroupedList,
  Switch,
  Toolbar,
} from "../../../frontend/foundation/foundation.tsx";
import { ModelRow } from "../../../frontend/games/model-row.tsx";
import { AgentActivityButton } from "../../../frontend/agent/agent-history.tsx";
import { maxQuestions, maxGuesses } from "../mind-reader.ts";
import { categories, type Category, type GamePerson } from "../game-records.ts";
import { Oracle, GameAvatar } from "./game-art.tsx";
import { GameInfo, GameNotice, type GamePageProps } from "./game-page.tsx";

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
      className="games reader"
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
        <GameModelPicker state={state} service={service} />
        {game?.result && (
          <Button onClick={() => navigation.push({ page: "play" })}>
            返回与{game.partner.name}的对话
          </Button>
        )}
        <GameNotice state={state} service={service} />
        {phase === "loading" ? (
          <p role="status">正在读取读心术…</p>
        ) : ongoing ? (
          <>
            <h3>正在进行</h3>
            <div className="games-row">
              <GameAvatar person={game.partner} />
              <GameInfo game={game} />
            </div>
          </>
        ) : player && partner ? (
          <>
            <Players
              people={people}
              playerId={player.id}
              setPlayerId={setPlayerId}
              partners={partners}
              selected={partner}
              onSelect={setPartnerId}
              active={navigation.current}
            />
            <h3>猜什么？</h3>
            <div className="games-grid" role="group" aria-label="题目范围">
              {categories.map((item) => (
                <button
                  type="button"
                  key={item}
                  aria-pressed={item === category}
                  onClick={() => setCategory(item)}
                >
                  {item}
                </button>
              ))}
            </div>
            <label className="games-secret">
              <input
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder="封存答案（选填）"
                aria-label="封存答案"
              />
              <span>本局结束后揭晓，搭档看不到。</span>
            </label>
          </>
        ) : (
          !state.rosterError && <p>请先在资料中准备至少两位人物。</p>
        )}
        {game && <ClearGame service={service} active={navigation.current} />}
      </div>
    </Page>
  );
}

function ClearGame({ service, active }: Pick<GamePageProps, "service"> & { active: boolean }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <Button variant="danger" onClick={() => setConfirm(true)}>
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
    </>
  );
}

function MindReaderCover() {
  return (
    <div className="games-hero">
      <Oracle />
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
  );
}

function GameModelPicker({ state, service }: Pick<GamePageProps, "state" | "service">) {
  const { connections, override, defaultId } = state.models;
  const { preferences } = service;
  const storyTools = useSyncExternalStore(preferences.subscribe, preferences.mindReaderStoryTools);
  const [error, setError] = useState("");
  function changeTools(value: boolean) {
    try {
      preferences.setMindReaderStoryTools(value);
      setError("");
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  return (
    <div className="game-settings">
      <GroupedList>
        <ModelRow
          label="读心术 API"
          connections={connections}
          value={override}
          inherited={defaultId}
          onSelect={(id) => service.selectModel(id)}
        />
        <Switch label="允许查询剧情资料" checked={storyTools} onCheckedChange={changeTools} />
      </GroupedList>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

function Players({
  playerId,
  setPlayerId,
  active,
  partners,
  people,
  selected,
  onSelect,
}: {
  people: readonly GamePerson[];
  playerId: string;
  setPlayerId: (id: string) => void;
  active: boolean;
  partners: readonly GamePerson[];
  selected: GamePerson;
  onSelect: (id: string) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!active) {
      return;
    }
    const list = row.current!;
    const choice = list.querySelector<HTMLButtonElement>('[aria-pressed="true"]')!;
    if (
      choice.offsetLeft < list.scrollLeft ||
      choice.offsetLeft + choice.offsetWidth > list.scrollLeft + list.clientWidth
    ) {
      list.scrollLeft = choice.offsetLeft - (list.clientWidth - choice.offsetWidth) / 2;
    }
  }, [selected.id, active, playerId]);
  return (
    <>
      <div className="games-heading">
        <h3>邀请搭档</h3>
        <label>
          我
          <select
            aria-label="我的身份"
            value={playerId}
            onChange={(e) => setPlayerId(e.target.value)}
          >
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="games-partners" ref={row} role="group" aria-label="邀请搭档">
        {partners.map((p) => (
          <button
            type="button"
            key={p.id}
            title={p.name}
            aria-pressed={p.id === selected.id}
            onClick={() => onSelect(p.id)}
          >
            <GameAvatar person={p} />
            <span>{p.name}</span>
          </button>
        ))}
      </div>
    </>
  );
}

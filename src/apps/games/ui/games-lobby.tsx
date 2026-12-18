import { useLayoutEffect, useRef, useState } from "react";
import {
  Button,
  NavBar,
  NavBarActionGroup,
  Page,
  SelectField,
  Toolbar,
} from "../../../frontend/foundation/foundation.tsx";
import { GameActivityButton } from "./game-activity.tsx";
import { maxQuestions, maxGuesses } from "../mind-reader.ts";
import { categories, type Category, type GamePerson } from "../game-records.ts";
import { Crystal, GameAvatar } from "./game-art.tsx";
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
  const { games, people, phase } = state;
  const ongoing = games.find((game) => !game.result);
  const player = people.find((p) => p.id === (playerId ?? games[0]?.player.id)) ?? people[0];
  const partners = people.filter((p) => p.id !== player?.id);
  const partner = partners.find((p) => p.id === (partnerId ?? games[0]?.partner.id)) ?? partners[0];

  function enterGame() {
    if (ongoing) {
      service.resume();
      navigation.push({ page: "play", id: ongoing.id });
    } else if (player && partner) {
      const id = service.start({
        playerId: player.id,
        partnerId: partner.id,
        category,
        secret: secret.trim() || undefined,
      });
      setSecret("");
      navigation.push({ page: "play", id });
    }
  }
  const ready =
    phase !== "loading" &&
    phase !== "saving" &&
    !!(ongoing || (state.models.selected && partner && !state.canRetry && !state.error));
  return (
    <Page
      className="games"
      navBar={
        <NavBar
          title="游戏室"
          back={{ label: "主屏", onClick: onHome }}
          right={
            <NavBarActionGroup label="游戏室记录">
              <GameActivityButton navigation={navigation} />
              <Button onClick={() => navigation.push({ page: "history" })}>对局记录</Button>
            </NavBarActionGroup>
          }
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
      <div className="games-lobby">
        <MindReaderCover />
        <GameModelPicker state={state} service={service} />
        <GameNotice state={state} service={service} />
        {phase === "loading" ? (
          <p role="status">正在读取游戏室…</p>
        ) : ongoing ? (
          <>
            <h3>正在进行</h3>
            <div className="games-row">
              <GameAvatar person={ongoing.partner} />
              <GameInfo game={ongoing} />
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
                maxLength={100}
                onChange={(e) => setSecret(e.target.value)}
                placeholder="封存答案（选填）"
                aria-label="封存答案"
              />
              <span>答案保存在对局记录里，搭档看不到。</span>
            </label>
          </>
        ) : (
          !state.error && <p>请先在资料中准备至少两位人物。</p>
        )}
      </div>
    </Page>
  );
}

function MindReaderCover() {
  return (
    <div className="games-hero">
      <Crystal />
      <h2>读心术</h2>
      <p>
        你想一个答案，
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
  const [error, setError] = useState("");
  const { connections, selected, missing } = state.models;
  const placeholder = !connections.length
    ? "请先在手机设置中添加连接"
    : missing
      ? "原连接已删除，请重选"
      : "请选择模型连接";
  return (
    <div className="games-model">
      <SelectField
        label="游戏室 API"
        value={selected?.id ?? ""}
        disabled={!connections.length || state.phase === "saving"}
        onChange={(event) => {
          try {
            service.selectModel(event.target.value);
            setError("");
          } catch (cause) {
            setError((cause as Error).message);
          }
        }}
      >
        <option disabled value="">
          {placeholder}
        </option>
        {connections.map(({ id, name, model }) => (
          <option key={id} value={id}>
            {name} · {model}
          </option>
        ))}
      </SelectField>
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

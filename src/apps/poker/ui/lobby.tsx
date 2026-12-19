import { useState } from "react";
import {
  Alert,
  Button,
  Page,
  NavBar,
  GroupedList,
  ListCell,
  Toolbar,
  SegmentedControl,
} from "../../../frontend/foundation/foundation.tsx";
import { AgentActivityButton } from "../../../frontend/agent/agent-history.tsx";
import { ModelRow } from "../../../frontend/games/model-row.tsx";
import type { Person, PokerSnapshot, Rules } from "../domain.ts";
import type { PokerService } from "../game-service.ts";
import { PlayingCard, SeatAvatar } from "./playing-card.tsx";

interface LobbyProps {
  service: PokerService;
  state: PokerSnapshot;
  rules: Rules;
  active: boolean;
  onHome: () => void;
  onAgent: () => void;
  onRules: () => void;
  onTable: () => void;
}

export function Lobby({
  service,
  state,
  rules,
  active,
  onHome,
  onAgent,
  onRules,
  onTable,
}: LobbyProps) {
  const { game, people, loading, models } = state;
  const [plan, setPlan] = useState<SeatPlan | undefined>(
    game && { count: game.players.length, ids: game.players.map((p) => p.id), human: game.human },
  );
  const count = plan?.count ?? (people.length === 3 ? 3 : 4);
  const human = plan ? plan.human : 0;
  const [confirm, setConfirm] = useState(false);
  const [failure, setFailure] = useState("");
  // 名单异步到达，按资料顺序补空位。保留已选 ID，避免资料修订后悄悄换人。
  const order = plan?.ids ?? [];
  const ids = [...order, ...people.filter((p) => !order.includes(p.id)).map((p) => p.id)].slice(
    0,
    count,
  );
  const incomplete = ids.length < count || ids.some((id) => !people.some((p) => p.id === id));
  const ready = !loading && !state.error && !incomplete && !!models.selected;

  function start() {
    setConfirm(false);
    try {
      service.start({ ids, human, rules });
      setFailure("");
      onTable();
    } catch (cause) {
      setFailure((cause as Error).message);
    }
  }

  return (
    <>
      <Page
        className="poker-lobby"
        inert={confirm}
        navBar={
          <NavBar
            title="扑克"
            back={{ label: "主屏", onClick: onHome }}
            right={<AgentActivityButton onClick={onAgent} />}
          />
        }
        footer={
          <Toolbar variant="action">
            <Button
              variant="filled"
              disabled={!ready}
              onClick={() => (game && game.mode !== "finished" ? setConfirm(true) : start())}
            >
              {game ? "新开一桌" : human === null ? "开始观战" : "开始游戏"}
            </Button>
          </Toolbar>
        }
      >
        <div className="poker-setup">
          <RoomOptions
            state={state}
            service={service}
            rules={rules}
            onTable={onTable}
            onRules={onRules}
          />
          {loading ? (
            <p role="status">正在读取人物…</p>
          ) : state.error ? (
            <p role="alert">
              {state.error} <Button onClick={() => service.reload()}>重新加载</Button>
            </p>
          ) : (
            <>
              <Seating people={people} plan={{ ids, count, human }} onChange={setPlan} />
              {incomplete && (
                <p role="status">
                  {people.length < count
                    ? `请先在资料中准备至少 ${count} 位人物。`
                    : "请重新选择已失效的人物。"}
                </p>
              )}
            </>
          )}
          <p className="poker-cost">
            离开牌桌后对局仍会继续。发言、出牌和过牌都可能触发多位 Agent
            请求模型并计费，可随时手动暂停。
          </p>
          {failure && <p role="alert">{failure}</p>}
        </div>
      </Page>
      {confirm && (
        <Alert
          title="新开一桌？"
          active={active}
          onDismiss={() => setConfirm(false)}
          actions={[
            { label: "取消", onClick: () => setConfirm(false) },
            { label: "开桌", destructive: true, onClick: start },
          ]}
        >
          当前对局、聊天和 Agent 记录将被替换，无法恢复。
        </Alert>
      )}
    </>
  );
}

function RoomOptions({
  state,
  service,
  rules,
  onTable,
  onRules,
}: Pick<LobbyProps, "state" | "service" | "rules" | "onTable" | "onRules">) {
  const { game, models } = state;
  return (
    <>
      <div className="poker-poster">
        <h2>粤西锄大地</h2>
        <p>先出完手牌就赢</p>
        <div aria-hidden="true">
          {["♠3", "♥2", "♦4"].map((card) => (
            <PlayingCard card={card} key={card} />
          ))}
        </div>
      </div>
      {game && (
        <div className="poker-resume">
          <button className="poker-return" type="button" onClick={onTable}>
            <strong>{game.mode === "finished" ? "回看对局" : "返回牌桌"}</strong>
            <span>{game.players.map((p) => p.name).join("、")}</span>›
          </button>
          {game.mode === "paused" ? (
            <span>已暂停</span>
          ) : (
            game.mode !== "finished" && <Button onClick={() => service.pause()}>暂停</Button>
          )}
        </div>
      )}
      <div className="game-settings">
        <GroupedList>
          <ModelRow
            label="扑克 API"
            value={models.override}
            connections={models.connections}
            inherited={models.defaultId}
            onSelect={(id) => service.selectModel(id)}
          />
          <ListCell
            title="房规"
            value={`${rules.clockwise ? "顺时针" : "逆时针"} · ${rules.jokers ? "54 张 · 含大小王" : "52 张"}`}
            onClick={onRules}
          />
        </GroupedList>
      </div>
    </>
  );
}

interface SeatPlan {
  ids: string[];
  count: number;
  human: number | null;
}
function Seating({
  people,
  plan,
  onChange,
}: {
  people: Person[];
  plan: SeatPlan;
  onChange: (plan: SeatPlan) => void;
}) {
  const { ids, count, human } = plan;
  const seats = Array.from({ length: count }, (_, seat) => people.find((p) => p.id === ids[seat]));
  const names = new Set<string>();
  const repeated = new Set<string>();
  for (const { name } of people) {
    if (names.has(name)) {
      repeated.add(name);
    }
    names.add(name);
  }

  function sit(seat: number, id: string) {
    const next = ids.slice();
    const other = next.indexOf(id);
    if (other !== -1) {
      next[other] = ids[seat]!;
    }
    next[seat] = id;
    onChange({ ...plan, ids: next });
  }
  return (
    <>
      <SegmentedControl
        value={String(count)}
        label="牌桌人数"
        options={[
          { value: "3", label: "三人局" },
          { value: "4", label: "四人局" },
        ]}
        onValueChange={(value) => {
          const size = Number(value);
          onChange({
            count: size,
            ids: ids.slice(0, size),
            human: human !== null && human >= size ? 0 : human,
          });
        }}
      />
      <div className="poker-seating">
        <div role="group" aria-label="按顺时针入座" className="poker-lineup">
          {seats.map((person, seat) => (
            <label key={seat} data-human={human === seat}>
              {person ? (
                <SeatAvatar person={person} seat={seat} />
              ) : (
                <span className="poker-avatar">+</span>
              )}
              <span>{person?.name ?? "空位"}</span>
              <small>
                {seat + 1} 座{human === seat ? " · 我" : " ˅"}
              </small>
              <select
                aria-label={`第 ${seat + 1} 座`}
                disabled={!ids[seat]}
                value={person?.id ?? ""}
                onChange={(e) => sit(seat, e.target.value)}
              >
                {!person && (
                  <option value="" disabled>
                    选择人物
                  </option>
                )}
                {people.map((p) => {
                  const current = ids.indexOf(p.id);
                  return (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {repeated.has(p.name) ? ` · ${p.id}` : ""}
                      {current !== -1 ? `（${current + 1} 座）` : ""}
                    </option>
                  );
                })}
              </select>
            </label>
          ))}
        </div>
        <label className="poker-human">
          我的身份
          <select
            aria-label="我的身份"
            value={human ?? "watch"}
            onChange={(e) =>
              onChange({
                ...plan,
                human: e.target.value === "watch" ? null : Number(e.target.value),
              })
            }
          >
            {seats.map((p, seat) => (
              <option key={seat} value={seat}>
                {seat + 1} 座 · {p?.name ?? "空位"}
              </option>
            ))}
            <option value="watch">观战 · 全部由 Agent 操控</option>
          </select>
        </label>
      </div>
    </>
  );
}

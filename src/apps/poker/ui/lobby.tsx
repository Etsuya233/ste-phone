import { useEffect, useState } from "react";
import { Alert, Button, Page } from "../../../frontend/foundation/foundation.tsx";
import { AgentActivityButton } from "../../../frontend/agent/agent-history.tsx";
import type { Person, PokerSnapshot, Rules } from "../domain.ts";
import type { PokerService } from "../game-service.ts";
import {
  loadSeatPlan,
  reconcileSeatPlan,
  saveRules,
  saveSeatPlan,
  type SavedSeatPlan,
} from "../lobby-storage.ts";
import { PlayingCard, SeatAvatar } from "./playing-card.tsx";

interface LobbyProps {
  service: PokerService;
  state: PokerSnapshot;
  rules: Rules;
  onRulesChange: (rules: Rules) => void;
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
  onRulesChange,
  active,
  onHome,
  onAgent,
  onRules,
  onTable,
}: LobbyProps) {
  const { game, people, loading, models, scopeKey } = state;
  const [edits, setEdits] = useState<{ scopeKey?: string; plan: SavedSeatPlan }>();
  const [editingSeat, setEditingSeat] = useState<number | null>(null);
  const [apiOpen, setApiOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [failure, setFailure] = useState("");

  const saved = scopeKey ? loadSeatPlan(scopeKey) : undefined;
  const basePlan: SavedSeatPlan | undefined =
    edits && edits.scopeKey === scopeKey
      ? edits.plan
      : game
        ? {
            count: game.players.length === 3 ? 3 : 4,
            ids: game.players.map((p) => p.id),
            human: game.human,
          }
        : saved;

  const resolved = reconcileSeatPlan(people, basePlan);
  const { count, ids, human, missingSeats } = resolved;
  const incomplete = ids.length < count || missingSeats.length > 0;
  const ready = !loading && !state.error && !incomplete && !!models.selected;

  useEffect(() => {
    if (editingSeat === null && !apiOpen) {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setEditingSeat(null);
        setApiOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editingSeat, apiOpen]);

  function commitPlan(next: SavedSeatPlan) {
    setEdits({ scopeKey, plan: next });
    saveSeatPlan(scopeKey, next);
    setFailure("");
  }

  function changeCount(nextCount: 3 | 4) {
    if (nextCount === count) {
      return;
    }
    const nextIds = ids.slice(0, nextCount);
    if (nextCount === 4 && nextIds.length < 4) {
      const filler = people.find((p) => !nextIds.includes(p.id))?.id ?? "";
      nextIds.push(filler);
    }
    commitPlan({
      count: nextCount,
      ids: nextIds,
      human: human !== null && human >= nextCount ? 0 : human,
    });
  }

  function sit(seat: number, id: string) {
    const next = ids.slice();
    const other = next.indexOf(id);
    if (other !== -1 && other !== seat) {
      next[other] = next[seat] ?? "";
    }
    next[seat] = id;
    commitPlan({ count, ids: next, human });
    setEditingSeat(null);
  }

  function shuffleSeats() {
    if (!people.length) {
      return;
    }
    const pool = people.map((p) => p.id);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }
    const nextIds = Array.from({ length: count }, (_, i) => pool[i] ?? "");
    commitPlan({ count, ids: nextIds, human });
  }

  function start() {
    setConfirm(false);
    try {
      saveSeatPlan(scopeKey, { count, ids, human });
      saveRules(rules);
      service.start({ ids, human, rules });
      setFailure("");
      onTable();
    } catch (cause) {
      setFailure((cause as Error).message);
    }
  }

  const pickedModel = models.connections.find((item) => item.id === models.override);
  const sharedModel = models.connections.find((item) => item.id === models.defaultId);
  const apiMissing = !models.selected;
  const apiLabel = pickedModel?.name ?? (sharedModel ? sharedModel.name : "选择 API");

  const sheetOpen = editingSeat !== null || apiOpen;

  return (
    <>
      <Page className="poker-lobby" layout="viewport" inert={confirm}>
        <div className="poker-lobby-shell">
          <header className="poker-lobby-header">
            <button type="button" className="poker-nav-pill" onClick={onHome}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M15 4l-8 8 8 8" />
              </svg>
              主屏
            </button>
            <h1 className="poker-lobby-brand">粤西锄大地</h1>
            <div className="poker-lobby-actions">
              <button
                type="button"
                className="poker-api-chip"
                data-missing={apiMissing}
                aria-label="选择扑克模型 API"
                onClick={() => setApiOpen(true)}
              >
                <i className="poker-api-dot" aria-hidden="true" />
                <span>{apiLabel}</span>
              </button>
              <button
                type="button"
                className="poker-icon-btn"
                aria-label="房规设置"
                title="房规设置"
                onClick={onRules}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 6q-5-3-10-1v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14" />
                </svg>
              </button>
              <AgentActivityButton onClick={onAgent} />
            </div>
          </header>

          <div className="poker-lobby-scroll">
            {apiMissing && (
              <button
                type="button"
                className="poker-banner poker-banner--warn"
                onClick={() => setApiOpen(true)}
              >
                <span>尚未为扑克选择可用模型 API</span>
                <strong>去选择 ›</strong>
              </button>
            )}

            {game && (
              <div className="poker-resume-card">
                <button type="button" className="poker-resume-main" onClick={onTable}>
                  <div className="poker-resume-cards" aria-hidden="true">
                    <PlayingCard card="♠3" />
                    <PlayingCard card="♥2" />
                  </div>
                  <div className="poker-resume-copy">
                    <strong>
                      {game.mode === "finished"
                        ? "回看上局对局"
                        : game.mode === "paused"
                          ? "继续暂停的牌局"
                          : "回到进行中的牌局"}
                    </strong>
                    <span>{game.players.map((p) => p.name).join(" · ")}</span>
                  </div>
                  <span className="poker-resume-go">入座 ›</span>
                </button>
                {game.mode !== "finished" && game.mode !== "paused" && (
                  <button
                    type="button"
                    className="poker-resume-pause"
                    onClick={() => service.pause()}
                  >
                    暂停
                  </button>
                )}
              </div>
            )}

            {loading ? (
              <div className="poker-lobby-state" role="status">
                正在读取人物资料…
              </div>
            ) : state.error ? (
              <div className="poker-lobby-state poker-lobby-state--error" role="alert">
                <span>{state.error}</span>
                <Button onClick={() => service.reload()}>重新加载</Button>
              </div>
            ) : (
              <>
                <MiniTable
                  people={people}
                  count={count}
                  ids={ids}
                  human={human}
                  rules={rules}
                  onSeatTap={setEditingSeat}
                  onInviteFourth={() => changeCount(4)}
                  onToggleDirection={() => onRulesChange({ ...rules, clockwise: !rules.clockwise })}
                  onOpenRules={onRules}
                />

                <div className="poker-table-bar">
                  <div className="poker-count-switch" role="group" aria-label="牌桌人数">
                    <button type="button" aria-pressed={count === 3} onClick={() => changeCount(3)}>
                      三人局
                    </button>
                    <button type="button" aria-pressed={count === 4} onClick={() => changeCount(4)}>
                      四人局
                    </button>
                  </div>
                  <button
                    type="button"
                    className="poker-bar-btn"
                    disabled={people.length < 2}
                    onClick={shuffleSeats}
                  >
                    随机换座
                  </button>
                  <button
                    type="button"
                    className="poker-bar-btn"
                    aria-pressed={human === null}
                    onClick={() => commitPlan({ count, ids, human: human === null ? 0 : null })}
                  >
                    {human === null ? "观战中" : "观战"}
                  </button>
                </div>

                {incomplete && (
                  <p className="poker-lobby-hint" role="status">
                    {people.length < count
                      ? `当前资料仅 ${people.length} 位人物，请先准备至少 ${count} 位，或切至三人局。`
                      : "请点击牌桌上的空位，补选入座人物。"}
                  </p>
                )}
              </>
            )}

            {failure && (
              <p className="poker-lobby-error" role="alert">
                {failure}
              </p>
            )}
          </div>

          <footer className="poker-lobby-dock">
            <button
              type="button"
              className="poker-start-btn"
              disabled={!ready}
              onClick={() => (game && game.mode !== "finished" ? setConfirm(true) : start())}
            >
              <span>{game ? "洗牌重开新局" : human === null ? "开桌观战" : "洗牌开局"}</span>
              {ready && (
                <small>
                  {count}人 · {rules.jokers ? "54张" : "52张"} ·{" "}
                  {human === null ? "全AI" : `${human + 1}座入局`}
                </small>
              )}
            </button>
            <p className="poker-cost-note">
              离开牌桌后对局仍会继续；发言与出牌会消耗模型额度，桌内可随时暂停。
            </p>
          </footer>

          {sheetOpen && (
            <div
              className="poker-sheet-backdrop"
              onClick={() => {
                setEditingSeat(null);
                setApiOpen(false);
              }}
            >
              <div
                className="poker-sheet"
                role="dialog"
                aria-modal="true"
                aria-label={editingSeat !== null ? `选择第 ${editingSeat + 1} 座人物` : "扑克 API"}
                onClick={(e) => e.stopPropagation()}
              >
                {editingSeat !== null && (
                  <SeatPickerSheet
                    seat={editingSeat}
                    people={people}
                    ids={ids}
                    human={human}
                    onPick={(id) => sit(editingSeat, id)}
                    onClaimHuman={() => {
                      commitPlan({
                        count,
                        ids,
                        human: human === editingSeat ? null : editingSeat,
                      });
                    }}
                    onClose={() => setEditingSeat(null)}
                  />
                )}
                {apiOpen && (
                  <ApiPickerSheet
                    models={models}
                    onSelect={(id) => {
                      service.selectModel(id);
                      setApiOpen(false);
                    }}
                    onClose={() => setApiOpen(false)}
                  />
                )}
              </div>
            </div>
          )}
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

function MiniTable({
  people,
  count,
  ids,
  human,
  rules,
  onSeatTap,
  onInviteFourth,
  onToggleDirection,
  onOpenRules,
}: {
  people: Person[];
  count: 3 | 4;
  ids: string[];
  human: number | null;
  rules: Rules;
  onSeatTap: (seat: number) => void;
  onInviteFourth: () => void;
  onToggleDirection: () => void;
  onOpenRules: () => void;
}) {
  const byId = new Map(people.map((p) => [p.id, p]));
  // 按顺时针几何位置排布：0=下，1=左，(4人时2=上、3=右；3人时2=右)。
  const slots: { slot: "bottom" | "left" | "top" | "right"; seat: number | null }[] =
    count === 4
      ? [
          { slot: "top", seat: 2 },
          { slot: "left", seat: 1 },
          { slot: "right", seat: 3 },
          { slot: "bottom", seat: 0 },
        ]
      : [
          { slot: "top", seat: null },
          { slot: "left", seat: 1 },
          { slot: "right", seat: 2 },
          { slot: "bottom", seat: 0 },
        ];

  return (
    <section className="poker-mini-stage" aria-label="牌桌入座预览">
      <div className="poker-mini-felt">
        <div className="poker-mini-center">
          <div className="poker-mini-fan" aria-hidden="true">
            <PlayingCard card="♠3" />
            <PlayingCard card="♥2" />
            <PlayingCard card="♦4" />
          </div>
          <button
            type="button"
            className="poker-dir-pill"
            onClick={onToggleDirection}
            title="点击切换出牌方向"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" data-clockwise={rules.clockwise}>
              <path d="M21 10a9 9 0 1 0-1.6 7M21 3v7h-7" />
            </svg>
            <span>{rules.clockwise ? "顺时针出牌" : "逆时针出牌"}</span>
          </button>
          <button type="button" className="poker-rule-pill" onClick={onOpenRules}>
            {rules.jokers ? "54张 · 含大小王" : "52张 · 经典"} · 房规 ›
          </button>
        </div>
      </div>

      {slots.map(({ slot, seat }) => {
        if (seat === null) {
          return (
            <button
              key="invite"
              type="button"
              className="poker-mini-seat poker-mini-seat--top poker-mini-seat--invite"
              onClick={onInviteFourth}
            >
              <span className="poker-invite-plus">+</span>
              <span className="poker-mini-name">邀第4人</span>
            </button>
          );
        }
        const person = ids[seat] ? byId.get(ids[seat]!) : undefined;
        const isMe = human === seat;
        return (
          <button
            key={seat}
            type="button"
            className={`poker-mini-seat poker-mini-seat--${slot}`}
            data-human={isMe}
            data-empty={!person}
            aria-label={`第 ${seat + 1} 座 ${person?.name ?? "空位"}${isMe ? "，我" : ""}`}
            onClick={() => onSeatTap(seat)}
          >
            {person ? (
              <SeatAvatar person={person} seat={seat} badge />
            ) : (
              <span className="poker-avatar-wrap">
                <span className="poker-avatar poker-avatar--empty">+</span>
                <span className="poker-seat-badge">{seat + 1}</span>
              </span>
            )}
            <span className="poker-mini-name">{person?.name ?? "点击选人"}</span>
            {isMe && <em className="poker-me-tag">我</em>}
          </button>
        );
      })}
    </section>
  );
}

function SeatPickerSheet({
  seat,
  people,
  ids,
  human,
  onPick,
  onClaimHuman,
  onClose,
}: {
  seat: number;
  people: Person[];
  ids: string[];
  human: number | null;
  onPick: (id: string) => void;
  onClaimHuman: () => void;
  onClose: () => void;
}) {
  const names = new Set<string>();
  const repeated = new Set<string>();
  for (const { name } of people) {
    if (names.has(name)) {
      repeated.add(name);
    }
    names.add(name);
  }
  const isMe = human === seat;

  return (
    <>
      <header className="poker-sheet-head">
        <div>
          <strong>第 {seat + 1} 座 · 选择牌友</strong>
          <small>点击已入座人物将自动对调座位</small>
        </div>
        <button type="button" className="poker-sheet-close" aria-label="关闭" onClick={onClose}>
          ×
        </button>
      </header>
      <div className="poker-sheet-role">
        <button type="button" className="poker-claim-btn" data-active={isMe} onClick={onClaimHuman}>
          {isMe ? "✓ 当前由我操控此座（点击切观战）" : "由我操控此座"}
        </button>
      </div>
      <div className="poker-picker-grid">
        {people.map((person) => {
          const currentSeat = ids.indexOf(person.id);
          const selectedHere = currentSeat === seat;
          return (
            <button
              key={person.id}
              type="button"
              className="poker-picker-item"
              data-selected={selectedHere}
              data-seated={currentSeat !== -1}
              onClick={() => onPick(person.id)}
            >
              <SeatAvatar person={person} seat={currentSeat !== -1 ? currentSeat : seat} />
              <span className="poker-picker-name">{person.name}</span>
              {repeated.has(person.name) && <small className="poker-picker-id">{person.id}</small>}
              {currentSeat !== -1 && (
                <em className="poker-picker-tag">
                  {selectedHere ? "当前" : `${currentSeat + 1}座`}
                </em>
              )}
            </button>
          );
        })}
      </div>
    </>
  );
}

function ApiPickerSheet({
  models,
  onSelect,
  onClose,
}: {
  models: PokerSnapshot["models"];
  onSelect: (id: string | null) => void;
  onClose: () => void;
}) {
  const [error, setError] = useState("");
  const shared = models.connections.find((c) => c.id === models.defaultId);
  const missing = models.override && !models.connections.some((c) => c.id === models.override);

  function choose(id: string | null) {
    try {
      onSelect(id);
      setError("");
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  return (
    <>
      <header className="poker-sheet-head">
        <div>
          <strong>扑克模型 API</strong>
          <small>各 AI 席位共用此模型连接</small>
        </div>
        <button type="button" className="poker-sheet-close" aria-label="关闭" onClick={onClose}>
          ×
        </button>
      </header>
      <div className="poker-api-list">
        {!models.connections.length ? (
          <p className="poker-api-empty">尚未添加模型连接，请先在手机「设置」中添加连接。</p>
        ) : (
          <>
            {shared && (
              <button
                type="button"
                className="poker-api-option"
                data-selected={models.override === null}
                onClick={() => choose(null)}
              >
                <div>
                  <strong>跟随游戏默认 · {shared.name}</strong>
                  <small>{shared.model}</small>
                </div>
                {models.override === null && <span>✓</span>}
              </button>
            )}
            {missing && <div className="poker-api-warn">原先指定的连接已删除，请重新选择：</div>}
            {models.connections.map((conn) => {
              const active = models.override === conn.id;
              return (
                <button
                  key={conn.id}
                  type="button"
                  className="poker-api-option"
                  data-selected={active}
                  onClick={() => choose(conn.id)}
                >
                  <div>
                    <strong>{conn.name}</strong>
                    <small>{conn.model}</small>
                  </div>
                  {active && <span>✓</span>}
                </button>
              );
            })}
          </>
        )}
        {error && (
          <p className="poker-lobby-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </>
  );
}

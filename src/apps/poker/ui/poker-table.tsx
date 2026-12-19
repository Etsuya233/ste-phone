import { useLayoutEffect, useRef, useState } from "react";
import { Page } from "../../../frontend/foundation/foundation.tsx";
import { AgentActivityButton } from "../../../frontend/agent/agent-history.tsx";
import type { PokerGame, PokerSnapshot, Card, Action, Play } from "../domain.ts";
import type { PokerService } from "../game-service.ts";
import { RulesHelp } from "./rules-page.tsx";
import { RoundHistory, TableChat } from "./table-chat.tsx";
import { useTablePlayback, useTableSounds, type Playback } from "./use-table-playback.ts";
import { SpectatorHands, Arena } from "./arena.tsx";
import { HandDock } from "./hand.tsx";
import { Suggestions } from "./suggestions.tsx";

interface TableProps {
  game: PokerGame;
  state: PokerSnapshot;
  service: PokerService;
  active: boolean;
  onBack: () => void;
  onAgent: () => void;
}
const titles = {
  chat: "牌桌记录",
  history: "出牌记录",
  rules: "本局房规",
  hands: "全部手牌",
  hints: "出牌提示",
  declare: "声明万能牌",
};
type Panel = keyof typeof titles;
export interface Selection {
  cards: Card[];
  wildcards?: Play["wildcards"];
}

function useTableControls({ table, human }: PokerGame) {
  const [failure, report] = useState("");
  function run(task: () => void) {
    try {
      task();
      report("");
      return true;
    } catch (cause) {
      report((cause as Error).message);
      return false;
    }
  }

  const [{ panel, focusSeq }, setPanel] = useState<{ panel?: Panel; focusSeq?: number }>({});
  const [read, markRead] = useState(0);
  const speech = table.events.findLast((e) => e.type === "say" && e.seat !== human);
  const unread = panel !== "chat" && !!speech && speech.seq > read;

  function show(next?: Panel, seq?: number) {
    if (panel === "chat") {
      markRead(table.events.length);
    }
    setPanel({ panel: next, focusSeq: seq });
    report("");
  }
  function onKeyDown(e: React.KeyboardEvent) {
    if (panel && e.key === "Escape") {
      e.stopPropagation();
      e.preventDefault();
      show();
    }
  }
  return { panel, focusSeq, show, unread, onKeyDown, run, failure, report };
}

export function PokerTable(props: TableProps) {
  const { game, service, state, active, onAgent } = props;
  const { human, table } = game;
  const [perspective, watch] = useState(0);
  const viewer = human ?? perspective;
  const [draft, write] = useState("");
  const [selection, select] = useState<Selection>({ cards: [] });
  const { panel, focusSeq, show, unread, onKeyDown, run, failure, report } = useTableControls(game);
  const playback = useTablePlayback(game, viewer, active);
  function send(action: Action) {
    if (!run(() => service.send(action, table.turnId, game.id))) {
      return;
    }
    if (action.type === "say") {
      write("");
    } else {
      select({ cards: [] });
      show();
    }
  }
  function restart() {
    run(() => service.start({ ids: game.players.map((p) => p.id), human, rules: table.rules }));
  }
  function choose(pick: Selection) {
    select(pick);
    report("");
    if (panel === "declare" || panel === "hints") {
      show();
    }
  }

  return (
    <Page className="poker-board" layout="viewport">
      <div className="poker-stage" data-foreground={playback.foreground} onKeyDown={onKeyDown}>
        <TableHeader
          {...props}
          playback={playback}
          run={run}
          panel={panel}
          show={show}
          unread={unread}
        />
        {failure && (
          <button type="button" className="poker-failure" onClick={() => report("")}>
            <span role="alert">{failure}</span> ×
          </button>
        )}
        <div className="poker-body">
          <div className="poker-field">
            <Arena
              game={game}
              viewer={viewer}
              state={state}
              onAgent={onAgent}
              playback={playback}
              onChat={(seq) => show("chat", seq)}
              onHistory={() => show("history")}
              restart={restart}
            />
            <HandDock
              game={game}
              playback={playback}
              thinking={state.seats[viewer]?.phase === "thinking"}
              viewer={viewer}
              selection={selection}
              select={choose}
              send={send}
              watch={watch}
              show={show}
            />
          </div>
          {panel && (
            <Tray active={active} panel={panel} show={show}>
              {panel === "rules" && (
                <div className="poker-scroll">
                  <RulesHelp rules={table.rules} />
                </div>
              )}
              {panel === "hands" && human === null && (
                <SpectatorHands
                  game={game}
                  viewer={viewer}
                  follow={(seat) => {
                    watch(seat);
                    show();
                  }}
                />
              )}
              {panel === "history" && <RoundHistory game={game} />}
              {panel === "chat" && (
                <TableChat
                  focusSeq={focusSeq}
                  active={active}
                  game={game}
                  draft={draft}
                  write={write}
                  submit={() => send({ type: "say", text: draft })}
                />
              )}
              {(panel === "hints" || panel === "declare") &&
                human !== null &&
                human === table.turn && (
                  <Suggestions
                    key={panel + table.turnId}
                    game={game}
                    selection={selection}
                    declare={panel === "declare"}
                    choose={choose}
                  />
                )}
            </Tray>
          )}
        </div>
      </div>
    </Page>
  );
}

interface HeaderProps extends TableProps {
  playback: Playback;
  run: (task: () => void) => boolean;
  panel?: Panel;
  show: (panel?: Panel) => void;
  unread: boolean;
}
function TableHeader(props: HeaderProps) {
  const { onBack, onAgent, panel, show, unread } = props;
  const sound = useTableSounds(props.game.human, props.playback);
  return (
    <div className="poker-header">
      <button type="button" onClick={onBack}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M15 4l-8 8 8 8" />
        </svg>
        大厅
      </button>
      <span className="poker-caption">粤西锄大地</span>
      <TableControls {...props} />
      <button
        type="button"
        aria-label="牌桌音效"
        title="牌桌音效"
        aria-pressed={sound.enabled}
        onClick={sound.toggle}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 9h4l5-5v16l-5-5H3Z" />
          <path d={sound.enabled ? "M16 8q4 4 0 8M19 5q7 7 0 14" : "M16 9l6 6m0-6-6 6"} />
        </svg>
      </button>
      <button
        type="button"
        aria-label="房规"
        title="房规"
        aria-pressed={panel === "rules"}
        onClick={() => show(panel === "rules" ? undefined : "rules")}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 6q-5-3-10-1v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14" />
        </svg>
      </button>
      <AgentActivityButton onClick={onAgent} />
      <button
        type="button"
        aria-label="聊天与记录"
        aria-pressed={panel === "chat"}
        data-unread={unread}
        onClick={() => show(panel === "chat" ? undefined : "chat")}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 17a9 9 0 0 1-2-6Q2 3 12 3T22 11T12 19L9 18.7 3 21Z M7 10h10m-10 4h6" />
        </svg>
        <span>聊天</span>
      </button>
    </div>
  );
}

function Tray({
  active,
  panel,
  show,
  children,
}: {
  active: boolean;
  panel: Panel;
  show: (panel?: Panel) => void;
  children: React.ReactNode;
}) {
  const close = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!active) {
      return;
    }
    const button = close.current!;
    const previous = (button.getRootNode() as ShadowRoot).activeElement as HTMLElement | null;
    button.focus({ preventScroll: true });
    return () => {
      queueMicrotask(() => {
        if (previous?.isConnected && !previous.closest("[hidden],[inert],:disabled")) {
          previous.focus({ preventScroll: true });
        }
      });
    };
  }, [active]);
  return (
    <aside className="poker-tray" aria-label={titles[panel]}>
      <header>
        <strong>{titles[panel]}</strong>
        {(panel === "chat" || panel === "history") && (
          <button
            type="button"
            className="poker-switch"
            onClick={() => show(panel === "chat" ? "history" : "chat")}
          >
            {panel === "chat" ? "出牌记录" : "返回聊天"}
          </button>
        )}
        <button type="button" ref={close} aria-label="收起侧栏" onClick={() => show()}>
          ×
        </button>
      </header>
      {children}
    </aside>
  );
}

function TableControls({
  service,
  game,
  state,
  run,
}: TableProps & { run: (task: () => void) => boolean }) {
  if (game.mode === "finished") {
    return null;
  }
  if (game.mode !== "paused") {
    return (
      <button
        type="button"
        className="poker-pause"
        aria-label="暂停整桌"
        onClick={() => service.pause()}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M8 5v14m8-14v14" strokeWidth="4" />
        </svg>
        {game.mode === "step" ? "推进中" : "暂停"}
      </button>
    );
  }
  const phase = state.seats[game.table.turn!]?.phase;
  const blocked = phase === "failed" || phase === "paused";
  return (
    <>
      <button
        type="button"
        className="poker-primary"
        disabled={!state.models.selected}
        onClick={() => run(() => service.resume())}
      >
        继续
      </button>
      {game.human === null && (
        <button
          type="button"
          disabled={!state.models.selected || blocked}
          onClick={() => run(() => service.step())}
        >
          下一手
        </button>
      )}
    </>
  );
}

import { useLayoutEffect, useRef, useState } from "react";
import { Page } from "../../../frontend/foundation/foundation.tsx";
import { AgentActivityButton } from "../../../frontend/agent/agent-history.tsx";
import type { PokerGame, PokerSnapshot, Card, Action, Play } from "../domain.ts";
import type { PokerService } from "../game-service.ts";
import { RulesHelp } from "./rules-page.tsx";
import { TableLedger, type LedgerTab } from "./table-chat.tsx";
import { useTablePlayback, useTableSounds, type Playback } from "./use-table-playback.ts";
import { FocalTable, OpponentsStrip, SpectatorHands } from "./arena.tsx";
import { HandDock } from "./hand.tsx";
import { tablePlayContext } from "./rounds.ts";
import { Suggestions } from "./suggestions.tsx";

interface TableProps {
  game: PokerGame;
  state: PokerSnapshot;
  service: PokerService;
  active: boolean;
  onBack: () => void;
  onAgent: () => void;
}

const sheetTitles = {
  rules: "本局房规",
  hands: "全部手牌",
  hints: "出牌提示",
  declare: "声明万能牌",
};
type SheetKind = keyof typeof sheetTitles;
type LedgerMode = "docked" | "collapsed" | "expanded";

export interface Selection {
  cards: Card[];
  wildcards?: Play["wildcards"];
}

export function PokerTable(props: TableProps) {
  const { game, service, state, active, onAgent } = props;
  const { human, table } = game;
  const [perspective, watch] = useState(0);
  const viewer = human ?? perspective;
  const [draft, write] = useState("");
  const [selection, select] = useState<Selection>({ cards: [] });
  const [failure, report] = useState("");
  const [ledgerMode, setLedgerMode] = useState<LedgerMode>("docked");
  const [ledgerTab, setLedgerTab] = useState<LedgerTab>("all");
  const [focusSeq, setFocusSeq] = useState<number>();
  const [sheet, setSheet] = useState<SheetKind>();
  const [quickChat, setQuickChat] = useState(false);
  const [readSeq, markRead] = useState(0);

  const playback = useTablePlayback(game, viewer, active);
  const playContext = tablePlayContext(table.events, playback.move?.seq ?? 0, playback.gathering);

  const lastOpponentSpeech = table.events.findLast((e) => e.type === "say" && e.seat !== human);
  const readingChat = ledgerMode !== "collapsed" && ledgerTab === "all";
  const unread = !readingChat && !!lastOpponentSpeech && lastOpponentSpeech.seq > readSeq;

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

  function send(action: Action) {
    if (!run(() => service.send(action, table.turnId, game.id))) {
      return;
    }
    if (action.type === "say") {
      write("");
      setQuickChat(false);
    } else {
      select({ cards: [] });
      setSheet(undefined);
    }
  }

  function restart() {
    run(() => service.start({ ids: game.players.map((p) => p.id), human, rules: table.rules }));
  }

  function choose(pick: Selection) {
    select(pick);
    report("");
    if (sheet === "declare" || sheet === "hints") {
      setSheet(undefined);
    }
  }

  function openChat(seq?: number) {
    markRead(table.events.length);
    setLedgerTab("all");
    setFocusSeq(seq);
    setLedgerMode("expanded");
  }

  function toggleLedgerFromHeader() {
    if (ledgerMode === "collapsed") {
      markRead(table.events.length);
      setLedgerMode("docked");
    } else if (ledgerMode === "docked") {
      markRead(table.events.length);
      setLedgerMode("expanded");
    } else {
      setLedgerMode("docked");
    }
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      if (sheet) {
        e.stopPropagation();
        e.preventDefault();
        setSheet(undefined);
      } else if (ledgerMode === "expanded") {
        e.stopPropagation();
        e.preventDefault();
        setLedgerMode("docked");
      } else if (quickChat) {
        e.stopPropagation();
        e.preventDefault();
        setQuickChat(false);
      }
    }
  }

  const sharedView = {
    game,
    viewer,
    state,
    playback,
    playContext,
    onAgent,
    onChat: (seq: number) => openChat(seq),
    onOpenLedger: () => {
      markRead(table.events.length);
      setLedgerMode(ledgerMode === "collapsed" ? "docked" : "expanded");
    },
    restart,
  };

  return (
    <Page className="poker-board" layout="viewport">
      <div
        className="poker-stage"
        data-foreground={playback.foreground}
        data-ledger={ledgerMode}
        onKeyDown={onKeyDown}
      >
        <TableHeader
          {...props}
          playback={playback}
          run={run}
          sheet={sheet}
          showSheet={(next) => {
            setSheet(next);
            report("");
          }}
          ledgerMode={ledgerMode}
          onToggleLedger={toggleLedgerFromHeader}
          unread={unread}
        />

        {failure && (
          <button type="button" className="poker-failure" onClick={() => report("")}>
            <span role="alert">{failure}</span> ×
          </button>
        )}

        <div className="poker-workspace" data-ledger={ledgerMode}>
          <OpponentsStrip {...sharedView} />
          <FocalTable {...sharedView} />

          {ledgerMode === "collapsed" ? (
            <aside className="poker-ledger-rail">
              <button
                type="button"
                className="poker-ledger-tab"
                data-unread={unread}
                aria-label="展开牌桌记录"
                onClick={() => {
                  markRead(table.events.length);
                  setLedgerMode("docked");
                }}
              >
                <span>牌谱</span>
              </button>
            </aside>
          ) : (
            <>
              {ledgerMode === "expanded" && (
                <div
                  className="poker-ledger-backdrop"
                  aria-hidden="true"
                  onClick={() => setLedgerMode("docked")}
                />
              )}
              <aside
                className="poker-ledger"
                data-expanded={ledgerMode === "expanded"}
                aria-label="牌桌记录"
              >
                <TableLedger
                  game={game}
                  tab={ledgerTab}
                  onTabChange={(next) => {
                    setLedgerTab(next);
                    if (next === "all") {
                      markRead(table.events.length);
                    }
                  }}
                  expanded={ledgerMode === "expanded"}
                  onToggleExpand={() =>
                    setLedgerMode(ledgerMode === "expanded" ? "docked" : "expanded")
                  }
                  onCollapse={() => {
                    markRead(table.events.length);
                    setLedgerMode("collapsed");
                  }}
                  focusSeq={focusSeq}
                  active={active}
                  draft={draft}
                  write={write}
                  submit={() => send({ type: "say", text: draft })}
                />
              </aside>
            </>
          )}

          <HandDock
            game={game}
            playback={playback}
            thinking={state.seats[viewer]?.phase === "thinking"}
            viewer={viewer}
            selection={selection}
            select={choose}
            send={send}
            watch={watch}
            show={(next) => {
              setSheet(next);
              report("");
            }}
            quickChatOpen={quickChat}
            onToggleQuickChat={() => setQuickChat((v) => !v)}
            draft={draft}
            write={write}
            submitChat={() => send({ type: "say", text: draft })}
          />
        </div>

        {sheet && (
          <OverlaySheet active={active} kind={sheet} onClose={() => setSheet(undefined)}>
            {sheet === "rules" && (
              <div className="poker-scroll">
                <RulesHelp rules={table.rules} />
              </div>
            )}
            {sheet === "hands" && human === null && (
              <SpectatorHands
                game={game}
                viewer={viewer}
                follow={(seat) => {
                  watch(seat);
                  setSheet(undefined);
                }}
              />
            )}
            {(sheet === "hints" || sheet === "declare") &&
              human !== null &&
              human === table.turn && (
                <Suggestions
                  key={sheet + table.turnId}
                  game={game}
                  selection={selection}
                  declare={sheet === "declare"}
                  choose={choose}
                />
              )}
          </OverlaySheet>
        )}
      </div>
    </Page>
  );
}

interface HeaderProps extends TableProps {
  playback: Playback;
  run: (task: () => void) => boolean;
  sheet?: SheetKind;
  showSheet: (next?: SheetKind) => void;
  ledgerMode: LedgerMode;
  onToggleLedger: () => void;
  unread: boolean;
}

function TableHeader(props: HeaderProps) {
  const { onBack, onAgent, sheet, showSheet, ledgerMode, onToggleLedger, unread } = props;
  const sound = useTableSounds(props.game.human, props.playback);
  return (
    <div className="poker-header">
      <button type="button" onClick={onBack}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M15 4l-8 8 8 8" />
        </svg>
        大厅
      </button>
      <TableControls {...props} />
      <span className="poker-header-spacer" aria-hidden="true" />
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
        aria-pressed={sheet === "rules"}
        onClick={() => showSheet(sheet === "rules" ? undefined : "rules")}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 6q-5-3-10-1v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14" />
        </svg>
      </button>
      <AgentActivityButton onClick={onAgent} />
      <button
        type="button"
        aria-label="牌桌记录与聊天"
        aria-pressed={ledgerMode === "expanded"}
        data-unread={unread}
        onClick={onToggleLedger}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 17a9 9 0 0 1-2-6Q2 3 12 3T22 11T12 19L9 18.7 3 21Z M7 10h10m-10 4h6" />
        </svg>
      </button>
    </div>
  );
}

function OverlaySheet({
  active,
  kind,
  onClose,
  children,
}: {
  active: boolean;
  kind: SheetKind;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!active) {
      return;
    }
    const button = closeRef.current!;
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
    <div className="poker-modal-backdrop" onClick={onClose}>
      <aside
        className="poker-modal-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={sheetTitles[kind]}
        onClick={(e) => e.stopPropagation()}
      >
        <header>
          <strong>{sheetTitles[kind]}</strong>
          <button type="button" ref={closeRef} aria-label="收起面板" onClick={onClose}>
            ×
          </button>
        </header>
        {children}
      </aside>
    </div>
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

import { ComposerInput } from "../../../frontend/foundation/foundation.tsx";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PokerGame, TableEvent } from "../domain.ts";
import { CardChips } from "./playing-card.tsx";

export type LedgerTab = "all" | "moves";

interface RoundGroup {
  round: number;
  events: TableEvent[];
}

function buildLedgerGroups(events: TableEvent[], tab: LedgerTab): RoundGroup[] {
  const groups: RoundGroup[] = [];
  let round = 1;
  let current: RoundGroup | undefined;

  for (const event of events) {
    if (tab === "moves" && event.type === "say") {
      continue;
    }
    if (!current || current.round !== round) {
      current = { round, events: [] };
      groups.push(current);
    }
    current.events.push(event);
    if (event.type === "skip_turn" && event.cleared) {
      round += 1;
    }
  }
  return groups;
}

export function TableLedger({
  game,
  tab,
  onTabChange,
  expanded,
  onToggleExpand,
  onCollapse,
  focusSeq,
  active,
  draft,
  write,
  submit,
}: {
  game: PokerGame;
  tab: LedgerTab;
  onTabChange: (tab: LedgerTab) => void;
  expanded: boolean;
  onToggleExpand: () => void;
  onCollapse: () => void;
  focusSeq?: number;
  active: boolean;
  draft: string;
  write: (s: string) => void;
  submit: () => void;
}) {
  const { players, table, human, mode } = game;
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const [following, setFollowing] = useState(!focusSeq);
  const groups = useMemo(() => buildLedgerGroups(table.events, tab), [table.events, tab]);
  const latest = table.events.at(-1);

  useLayoutEffect(() => {
    if (!focusSeq) {
      return;
    }
    const feed = log.current;
    const entry = feed?.querySelector(`[data-seq="${focusSeq}"]`);
    if (feed && entry) {
      feed.scrollTop += entry.getBoundingClientRect().top - feed.getBoundingClientRect().top - 12;
      setFollowing(feed.scrollHeight - feed.scrollTop - feed.clientHeight < 20);
    }
  }, [focusSeq, tab]);

  useLayoutEffect(() => {
    if (active && following && log.current) {
      log.current.scrollTop = log.current.scrollHeight;
    }
  }, [latest, tab, active, following]);

  return (
    <div className="poker-ledger-inner">
      <header className="poker-ledger-head">
        <div className="poker-ledger-tabs" role="tablist" aria-label="记录筛选">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "all"}
            onClick={() => onTabChange("all")}
          >
            全部
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "moves"}
            onClick={() => onTabChange("moves")}
          >
            出牌
          </button>
        </div>
        <div className="poker-ledger-tools">
          <button
            type="button"
            className="poker-ledger-expand"
            aria-label={expanded ? "还原侧栏宽度" : "展宽记录栏"}
            title={expanded ? "还原" : "展宽"}
            onClick={onToggleExpand}
          >
            {expanded ? "⤡" : "⤢"}
          </button>
          <button type="button" aria-label="收起侧栏" title="收起" onClick={onCollapse}>
            ›
          </button>
        </div>
      </header>

      <div
        className="poker-scroll poker-ledger-feed"
        ref={log}
        role="log"
        onScroll={(e) => {
          const el = e.currentTarget;
          setFollowing(el.scrollHeight - el.scrollTop - el.clientHeight < 20);
        }}
      >
        {!groups.length && (
          <p className="poker-ledger-empty">
            {tab === "moves" ? "等待首手出牌…" : "牌局开始，等待首手出牌或发言。"}
          </p>
        )}
        {groups.map((group) => (
          <section className="poker-ledger-round" key={group.round}>
            <div className="poker-round-sep">
              <span>第 {group.round} 轮</span>
            </div>
            {group.events.map((event) => {
              const person = players[event.seat]!;
              const isOwn = human === event.seat;
              if (event.type === "play_cards") {
                const special = ["炸弹", "同花顺", "王炸"].includes(event.handType);
                return (
                  <div
                    key={event.seq}
                    className="poker-log-move"
                    data-seq={event.seq}
                    data-focus={event.seq === focusSeq}
                    data-own={isOwn}
                    data-special={special}
                  >
                    <div className="poker-log-row">
                      <i
                        className={`poker-seat-dot poker-seat-dot-${event.seat}`}
                        aria-hidden="true"
                      />
                      <strong className="poker-log-name">{isOwn ? "你" : person.name}</strong>
                      <span className="poker-log-type" data-special={special}>
                        {event.handType}
                        {event.remaining === 0 ? "·胜" : ""}
                      </span>
                    </div>
                    <CardChips play={event} />
                  </div>
                );
              }
              if (event.type === "skip_turn") {
                return (
                  <div
                    key={event.seq}
                    className="poker-log-pass"
                    data-seq={event.seq}
                    data-cleared={event.cleared}
                  >
                    <i
                      className={`poker-seat-dot poker-seat-dot-${event.seat}`}
                      aria-hidden="true"
                    />
                    <span className="poker-log-name">{isOwn ? "你" : person.name}</span>
                    <em className="poker-pass-tag">{event.cleared ? "过 · 清台" : "过"}</em>
                  </div>
                );
              }
              return (
                <div
                  key={event.seq}
                  className="poker-log-say"
                  data-seq={event.seq}
                  data-focus={event.seq === focusSeq}
                  data-own={isOwn}
                >
                  <div className="poker-log-say-head">
                    <i
                      className={`poker-seat-dot poker-seat-dot-${event.seat}`}
                      aria-hidden="true"
                    />
                    <small>{isOwn ? "你" : person.name}</small>
                  </div>
                  <p>{event.text}</p>
                </div>
              );
            })}
          </section>
        ))}
      </div>

      {!following && (
        <button
          type="button"
          className="poker-jump"
          onClick={() => {
            setFollowing(true);
            if (log.current) {
              log.current.scrollTop = log.current.scrollHeight;
            }
          }}
        >
          最新动态 ↓
        </button>
      )}

      {human !== null && mode !== "finished" && (
        <form
          className="poker-compose"
          data-expanded={expanded}
          onSubmit={(e) => {
            e.preventDefault();
            submit();
            setFollowing(true);
          }}
        >
          <ComposerInput
            submitOnEnter
            value={draft}
            aria-label="发言"
            placeholder={mode === "paused" ? "暂停中…" : "聊一句…"}
            onChange={(e) => write(e.target.value)}
            ref={inputRef}
          />
          <button
            type="submit"
            className="poker-primary"
            disabled={!draft.trim() || mode !== "running"}
          >
            发送
          </button>
        </form>
      )}
    </div>
  );
}

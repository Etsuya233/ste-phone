import { ComposerInput, SelectField } from "../../../frontend/foundation/foundation.tsx";
import { useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import type { Action, Card, PokerGame } from "../domain.ts";
import { compareCards } from "../rules/index.ts";
import { jokers } from "../rules/hands.ts";
import { PlayingCard, SeatAvatar } from "./playing-card.tsx";
import type { Selection } from "./poker-table.tsx";
import { previewSelection } from "./rounds.ts";
import type { Playback } from "./use-table-playback.ts";

interface HandProps {
  game: PokerGame;
  playback: Playback;
  thinking: boolean;
  viewer: number;
  selection: Selection;
  select: (pick: Selection) => void;
  send: (action: Action) => void;
  watch: (seat: number) => void;
  show: (panel: "hands" | "hints" | "declare") => void;
  quickChatOpen: boolean;
  onToggleQuickChat: () => void;
  draft: string;
  write: (s: string) => void;
  submitChat: () => void;
}

function bySuit(a: Card, b: Card) {
  return (
    (jokers.includes(a) || jokers.includes(b)
      ? 0
      : "♦♣♥♠".indexOf(a[0]!) - "♦♣♥♠".indexOf(b[0]!)) || compareCards(a, b)
  );
}

export function HandDock({
  game,
  playback,
  thinking,
  viewer,
  selection,
  select,
  send,
  watch,
  show,
  quickChatOpen,
  onToggleQuickChat,
  draft,
  write,
  submitChat,
}: HandProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [suit, setSuit] = useState(false);
  const { human, players, table, mode } = game;
  const { cards, wildcards } = selection;
  const hand = playback.hands[viewer]!;
  const isTurn = playback.caughtUp && table.turn === human && mode === "running";
  const needsWild =
    table.rules.jokers &&
    table.rules.wild &&
    cards.some((c) => jokers.includes(c)) &&
    cards.some((c) => !jokers.includes(c));
  const declare = needsWild && !wildcards;

  const evalPreview = useMemo(() => {
    if (human === null || mode === "finished" || !cards.length) {
      return null;
    }
    return previewSelection(table, cards, wildcards);
  }, [human, mode, table, cards, wildcards]);

  return (
    <div className="poker-dock" data-current={playback.current === viewer}>
      {quickChatOpen && human !== null && mode !== "finished" && (
        <form
          className="poker-quick-chat"
          onSubmit={(e) => {
            e.preventDefault();
            submitChat();
          }}
        >
          <ComposerInput
            submitOnEnter
            autoFocus
            value={draft}
            aria-label="快捷发言"
            placeholder={mode === "paused" ? "已暂停，继续后可发送" : "对牌桌说点什么…"}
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
          <button
            type="button"
            className="poker-quick-close"
            aria-label="收起快捷发言"
            onClick={onToggleQuickChat}
          >
            ×
          </button>
        </form>
      )}

      <div className="poker-me-bar">
        {human === null ? (
          <div className="poker-spectate-bar">
            <div className="poker-watch-pick">
              <SeatAvatar person={players[viewer]!} seat={viewer} badge />
              {thinking && <i className="poker-thinking" aria-label="思考中" />}
              <SelectField
                value={viewer}
                aria-label="观战视角"
                onChange={(e) => watch(Number(e.target.value))}
              >
                {players.map((p, i) => (
                  <option key={p.id} value={i}>
                    {i + 1}座 · {p.name}
                  </option>
                ))}
              </SelectField>
            </div>
            <span className="poker-count" data-single={hand.length === 1}>
              {hand.length === 1 ? "报单" : `${hand.length} 张`}
            </span>
            <button type="button" className="poker-mini-btn" onClick={() => show("hands")}>
              全部手牌
            </button>
          </div>
        ) : (
          <>
            <div className="poker-owner">
              <SeatAvatar person={players[human]!} seat={human} badge />
              <span className="poker-owner-name">{players[human]!.name}</span>
              <span className="poker-count" data-single={hand.length === 1}>
                {hand.length === 1 ? "报单" : `${hand.length} 张`}
              </span>
            </div>
            <div className="poker-me-right">
              {evalPreview && (
                <span className="poker-eval-pill" data-tone={evalPreview.tone}>
                  {evalPreview.text}
                </span>
              )}
              {mode !== "finished" && (
                <button
                  type="button"
                  className="poker-chat-trigger"
                  aria-label="牌桌发言"
                  aria-pressed={quickChatOpen}
                  onClick={onToggleQuickChat}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 17a9 9 0 0 1-2-6Q2 3 12 3T22 11T12 19L9 18.7 3 21Z M7 10h10m-10 4h6" />
                  </svg>
                  <span>发言</span>
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {wildcards && (
        <span className="poker-declared">
          {Object.entries(wildcards)
            .map(([king, face]) => `${king} → ${face}`)
            .join(" · ")}
        </span>
      )}

      {(hand.length > 0 || (human !== null && mode !== "finished")) && (
        <div className="poker-actions">
          {hand.length > 0 && (
            <button
              type="button"
              onClick={() => setSuit(!suit)}
              title={suit ? "按点数排列" : "按花色排列"}
              aria-pressed={suit}
            >
              {suit ? "按点数" : "按花色"}
            </button>
          )}
          {human !== null && mode !== "finished" && (
            <>
              <button type="button" disabled={!isTurn} onClick={() => show("hints")}>
                提示
              </button>
              <button
                type="button"
                disabled={!isTurn || !table.target}
                onClick={() => send({ type: "skip_turn" })}
              >
                过牌
              </button>
              <button
                type="button"
                className="poker-primary poker-play-btn"
                disabled={!cards.length || !isTurn}
                onClick={() =>
                  declare ? show("declare") : send({ type: "play_cards", cards, wildcards })
                }
              >
                {declare ? "声明" : "出牌"}
              </button>
            </>
          )}
        </div>
      )}

      <Cards
        cards={suit ? hand.toSorted(bySuit) : hand}
        selection={human !== null && mode !== "finished" ? selection : undefined}
        select={select}
      />
    </div>
  );
}

interface Drag {
  pointer: number;
  start: number;
  end: number;
  picking: boolean;
  initial: Card[];
  bounds: DOMRect[];
}

export function Cards({
  cards,
  selection,
  select,
}: {
  cards: Card[];
  selection?: Selection;
  select?: (selection: Selection) => void;
}) {
  const drag = useRef<Drag>(undefined);
  const initial = selection?.cards ?? [];
  const style = { "--cards": cards.length, "--half": Math.ceil(cards.length / 2) } as CSSProperties;

  function sweep(start: number, end: number, picking: boolean, base: Card[]) {
    const touched = cards.slice(Math.min(start, end), Math.max(start, end) + 1);
    select!({
      cards: picking
        ? [...new Set([...base, ...touched])]
        : base.filter((c) => !touched.includes(c)),
    });
  }

  function begin(e: PointerEvent<HTMLDivElement>) {
    if (!selection || !e.isPrimary || e.button !== 0) {
      return;
    }
    const wrap = e.currentTarget;
    const index = Array.from(wrap.children).findIndex((el) => el.contains(e.target as Node));
    if (index < 0) {
      return;
    }
    const picking = !initial.includes(cards[index]!);
    // 记录按下时各列位置，选牌抬高后仍按原位置划过，回划可缩小范围。
    const bounds = Array.from(wrap.children, (el) => el.getBoundingClientRect());
    drag.current = { pointer: e.pointerId, start: index, end: index, picking, initial, bounds };
    wrap.setPointerCapture(e.pointerId);
    sweep(index, index, picking, initial);
  }

  function move(e: PointerEvent<HTMLDivElement>) {
    const cursor = drag.current;
    if (!cursor || cursor.pointer !== e.pointerId) {
      return;
    }
    const end = cursor.bounds.findLastIndex(
      (rect) => rect.left <= e.clientX && rect.top <= e.clientY && rect.bottom >= e.clientY,
    );
    if (end < 0 || cursor.end === end) {
      return;
    }
    cursor.end = end;
    sweep(cursor.start, end, cursor.picking, cursor.initial);
  }

  if (!cards.length) {
    return null;
  }
  return (
    <div
      className="poker-hand"
      data-long={cards.length > 10}
      data-select={!!selection}
      style={style}
      onPointerDown={begin}
      onPointerMove={move}
      onLostPointerCapture={() => {
        drag.current = undefined;
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {cards.map((card, index) =>
        selection ? (
          <button
            type="button"
            key={card}
            aria-label={
              selection.wildcards?.[card] ? `${card}作${selection.wildcards[card]}` : card
            }
            aria-pressed={initial.includes(card)}
            onClick={(e) => {
              if (e.detail === 0) {
                sweep(index, index, !initial.includes(card), initial);
              }
            }}
          >
            <PlayingCard card={card} as={selection.wildcards?.[card]} />
          </button>
        ) : (
          <PlayingCard card={card} key={card} />
        ),
      )}
    </div>
  );
}

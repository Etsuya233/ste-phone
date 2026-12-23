import { useLayoutEffect, useRef, useState } from "react";
import { NavBar, Page } from "../../../frontend/foundation/foundation.tsx";
import { inspectGame, maxGuesses, maxQuestions } from "../mind-reader.ts";
import { GameInfo, outcome, type GamePageProps } from "./game-page.tsx";
import { isPlayerEvent, type GameEvent, type Game } from "../game-records.ts";

type ClueEntry =
  | { kind: "qa" | "guess"; index: number; prompt: string; reply?: string }
  | { kind: "chat"; text: string };

type ChatItem =
  | { kind: "message"; event: GameEvent }
  | { kind: "milestone"; label: string; prompt: string; reply: string; tone: string };

function replyTone(text: string) {
  switch (text) {
    case "是":
      return "yes";
    case "否":
      return "no";
    case "部分符合":
      return "partly";
    case "不确定":
      return "unsure";
    case "猜对了":
      return "caught";
    case "猜错了":
      return "missed";
    default:
      return "custom";
  }
}

/** 将公开事件流整理成问答配对、猜测裁决与闲聊，便于手记速览。 */
function buildClueEntries(events: readonly GameEvent[]): ClueEntry[] {
  const entries: ClueEntry[] = [];
  let questions = 0;
  let guesses = 0;
  let openQa: Extract<ClueEntry, { kind: "qa" | "guess" }> | undefined;
  let openGuess: Extract<ClueEntry, { kind: "qa" | "guess" }> | undefined;
  for (const event of events) {
    if (event.type === "question") {
      openQa = { kind: "qa", index: ++questions, prompt: event.text };
      entries.push(openQa);
    } else if (event.type === "answer" && openQa) {
      openQa.reply = event.text;
      openQa = undefined;
    } else if (event.type === "guess") {
      openGuess = { kind: "guess", index: ++guesses, prompt: event.text };
      entries.push(openGuess);
    } else if (event.type === "verdict" && openGuess) {
      openGuess.reply = event.text;
      openGuess = undefined;
    } else if (event.type === "chat") {
      entries.push({ kind: "chat", text: event.text });
    }
  }
  return entries;
}

/** 在对话流里穿插已完成的问答和猜测锚点，保留搭档回应的上下文。 */
function buildChatItems(events: readonly GameEvent[], showThoughts: boolean): ChatItem[] {
  const items: ChatItem[] = [];
  let questions = 0;
  let guesses = 0;
  let pendingQuestion = "";
  let pendingGuess = "";
  for (const event of events) {
    if (event.type === "question") {
      questions++;
      pendingQuestion = event.text;
    } else if (event.type === "answer") {
      items.push({
        kind: "milestone",
        label: `第 ${questions} 问`,
        prompt: pendingQuestion,
        reply: event.text,
        tone: replyTone(event.text),
      });
    } else if (event.type === "guess") {
      guesses++;
      pendingGuess = event.text;
    } else if (event.type === "verdict") {
      items.push({
        kind: "milestone",
        label: `第 ${guesses} 猜`,
        prompt: pendingGuess,
        reply: event.text,
        tone: replyTone(event.text),
      });
    } else if (event.type === "thought") {
      if (showThoughts) {
        items.push({ kind: "message", event });
      }
    } else if (event.type === "say" || event.type === "requestHint" || event.type === "chat") {
      items.push({ kind: "message", event });
    }
  }
  return items;
}

export function GameClues({ state, navigation }: GamePageProps) {
  const [onlyCore, setOnlyCore] = useState(false);
  const game = state.game!;
  const board = inspectGame(game);
  const allEntries = buildClueEntries(game.events);
  const hasChat = allEntries.some((entry) => entry.kind === "chat");
  const entries = onlyCore ? allEntries.filter((entry) => entry.kind !== "chat") : allEntries;
  return (
    <Page
      lightStatusBar
      className="games reader games-clues-page"
      navBar={<NavBar title="推理手记" back={{ label: "读心术", onClick: navigation.pop }} />}
    >
      <div className="games-clues">
        <header className="games-clues-head">
          <span className="games-clues-kicker">本局线索</span>
          <GameInfo game={game} />
          <div className="games-clues-bar">
            <div className="games-clues-tally">
              <span>
                提问 <b>{board.questions}</b> / {maxQuestions}
              </span>
              <i aria-hidden="true">·</i>
              <span>
                猜测 <b>{board.guesses}</b> / {maxGuesses}
              </span>
            </div>
            {hasChat && (
              <div className="games-clues-filter" role="group" aria-label="筛选线索">
                <button type="button" aria-pressed={!onlyCore} onClick={() => setOnlyCore(false)}>
                  全部
                </button>
                <button type="button" aria-pressed={onlyCore} onClick={() => setOnlyCore(true)}>
                  仅问答
                </button>
              </div>
            )}
          </div>
          {game.result && (
            <div className="games-clues-verdict" data-outcome={game.result}>
              <strong>{outcome[game.result]}</strong>
              {game.secret && (
                <span>
                  答案是 <b>{game.secret}</b>
                </span>
              )}
            </div>
          )}
        </header>
        {entries.length ? (
          <ClueNotes entries={entries} />
        ) : (
          <p className="games-clues-empty">还没有线索。</p>
        )}
      </div>
    </Page>
  );
}

function ClueNotes({ entries }: { entries: readonly ClueEntry[] }) {
  return (
    <ol className="games-notes">
      {entries.map((entry, i) => {
        if (entry.kind === "chat") {
          return (
            <li key={i} className="games-note-chat">
              <span className="games-notes-tag">闲聊</span>
              <p>{entry.text}</p>
            </li>
          );
        }
        const label = entry.kind === "guess" ? `第 ${entry.index} 猜` : `第 ${entry.index} 问`;
        const tone = entry.reply ? replyTone(entry.reply) : "pending";
        return (
          <li key={i} className="games-note-pair" data-kind={entry.kind} data-tone={tone}>
            <div className="games-note-top">
              <span className="games-notes-tag">{label}</span>
              <span className="games-note-stamp" data-tone={tone}>
                {entry.reply ?? (entry.kind === "guess" ? "等待判定" : "等待回答")}
              </span>
            </div>
            <p className="games-note-prompt">{entry.prompt}</p>
          </li>
        );
      })}
    </ol>
  );
}

export function GameChat({
  game,
  active,
  onReview,
  onReplyHint,
}: {
  game: Game;
  active: boolean;
  onReview: () => void;
  onReplyHint?: () => void;
}) {
  const [showThoughts, setShowThoughts] = useState(true);
  const list = useRef<HTMLDivElement>(null);
  const hasThoughts = game.events.some((event) => event.type === "thought");
  const items = buildChatItems(game.events, showThoughts);
  useLayoutEffect(() => {
    const container = list.current!;
    if (active) {
      container.scrollTop = container.scrollHeight;
    }
  }, [active, items.length]);
  return (
    <section className="games-chat">
      <div className="games-heading">
        <h3>对话</h3>
        <div className="games-chat-actions">
          {hasThoughts && (
            <button
              type="button"
              className="games-thought-toggle"
              aria-pressed={showThoughts}
              onClick={() => setShowThoughts((visible) => !visible)}
            >
              心声
            </button>
          )}
          <button type="button" className="games-clue-link" onClick={onReview}>
            推理手记
          </button>
        </div>
      </div>
      <div className="games-chat-log" ref={list} role="log" aria-label="对话">
        {items.length ? (
          <ChatBubbles items={items} onReplyHint={game.result ? undefined : onReplyHint} />
        ) : (
          <span>可以随时和搭档聊天，或给点小线索。</span>
        )}
      </div>
    </section>
  );
}

function ChatBubbles({
  items,
  onReplyHint,
}: {
  items: readonly ChatItem[];
  onReplyHint?: () => void;
}) {
  return (
    <div className="games-chat-messages">
      {items.map((item, i) => {
        if (item.kind === "milestone") {
          return (
            <div key={i} className="games-chat-milestone" data-tone={item.tone}>
              <span className="games-milestone-label">{item.label}</span>
              <span className="games-milestone-prompt">{item.prompt}</span>
              <span className="games-milestone-reply" data-tone={item.tone}>
                {item.reply}
              </span>
            </div>
          );
        }
        const { event } = item;
        if (event.type === "thought") {
          return (
            <div key={i} className="games-thought-card" data-type="thought">
              <span className="games-thought-head">
                <svg
                  role="img"
                  aria-label="内心独白"
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path d="M7 16a5 5 0 0 1-1-9.9 6 6 0 0 1 11.3.2A5 5 0 0 1 17 16Z" />
                  <circle cx="6" cy="20" r="1.4" />
                </svg>
                心声
              </span>
              <p>{event.text}</p>
            </div>
          );
        }
        if (event.type === "requestHint") {
          return (
            <div key={i} className="games-hint-card" data-type="requestHint">
              <div className="games-hint-head">
                <b>✦ 搭档求提示</b>
                {onReplyHint && (
                  <button type="button" className="games-hint-reply" onClick={onReplyHint}>
                    给条线索 →
                  </button>
                )}
              </div>
              <p>{event.text}</p>
            </div>
          );
        }
        return (
          <p
            key={i}
            className={isPlayerEvent(event) ? "games-mine" : undefined}
            data-type={event.type}
          >
            {event.text}
          </p>
        );
      })}
    </div>
  );
}

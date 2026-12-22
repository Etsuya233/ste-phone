import { useState } from "react";
import type { Board } from "../mind-reader.ts";
import { maxGuesses, maxQuestions } from "../mind-reader.ts";
import type { Game } from "../game-records.ts";
import type { MindReaderService } from "../game-service.ts";
import { GameAvatar, Life, SealedLetter } from "./game-art.tsx";
import { ResultPlate } from "./reader-result.tsx";

const primaryChoices = ["是", "否"] as const;
const secondaryChoices = ["部分符合", "不确定"] as const;
const guessChoices = ["猜对了", "猜错了"] as const;
const tones = {
  是: "yes",
  否: "no",
  不确定: "unsure",
  部分符合: "partly",
  猜对了: "caught",
  猜错了: "missed",
} as const;

interface ReaderTableProps {
  service: MindReaderService;
  game: Game;
  board: Board;
  phase: ReturnType<MindReaderService["getSnapshot"]>["phase"];
  disabled: boolean;
  canReplay: boolean;
  freeAnswerActive: boolean;
  onFreeAnswer: () => void;
  onLobby: () => void;
}

export function ReaderTable({
  service,
  game,
  board,
  phase,
  disabled,
  canReplay,
  freeAnswerActive,
  onFreeAnswer,
  onLobby,
}: ReaderTableProps) {
  const [peekSecret, setPeekSecret] = useState(false);
  const { pending, questions, guesses, expression } = board;
  const busy = phase === "thinking" && !game.result;
  const guessing = pending?.type === "guess";
  // 思考期间保留角色最近一次表情，只在尚无表情时展示引导文案。
  const mood =
    expression ||
    (game.result
      ? "对局已结束"
      : busy
        ? "正在感应你的心思…"
        : pending
          ? "等待你的回答…"
          : "静静地注视着你");
  return (
    <>
      <section
        className="reader-table"
        data-busy={busy}
        data-result={game.result ?? "playing"}
        aria-live="polite"
      >
        <ReaderTopBar
          game={game}
          questions={questions}
          guesses={guesses}
          mood={mood}
          busy={busy}
          peekSecret={peekSecret}
          onToggleSecret={() => setPeekSecret((open) => !open)}
          onStop={() => service.stop()}
        />
        {game.secret && !game.result && peekSecret && (
          <div className="reader-secret-peek">
            <span className="reader-secret-peek-copy">
              <small>封存答案 · 仅你可见</small>
              <strong>{game.secret}</strong>
            </span>
            <button
              type="button"
              className="reader-secret-close"
              onClick={() => setPeekSecret(false)}
            >
              合上
            </button>
          </div>
        )}
        {game.result ? (
          <ResultPlate
            key={game.createdAt + "-" + game.result}
            game={game}
            board={board}
            canReplay={canReplay}
            onReplay={() =>
              service.start({
                playerId: game.player.id,
                partnerId: game.partner.id,
                category: game.category,
              })
            }
            onLobby={onLobby}
          />
        ) : pending ? (
          <PromptCard
            key={pending.type + "-" + guesses + "-" + questions}
            type={pending.type}
            eyebrow={guessing ? "我的答案是" : `第 ${questions} 问`}
            text={pending.text}
          />
        ) : busy ? (
          <div className="games-prompt games-ponder" aria-label="等待提问">
            <span className="reader-ponder-label" aria-hidden="true">
              正在读心
            </span>
            <span className="reader-ponder-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </div>
        ) : (
          <div className="games-prompt reader-idle">
            <span className="reader-card-eyebrow">轮到你</span>
            <span className="reader-idle-text">和搭档聊聊，或给点线索</span>
          </div>
        )}
      </section>
      {!game.result && pending && (
        <ChoiceDeck
          service={service}
          guessing={guessing}
          disabled={disabled}
          freeAnswerActive={freeAnswerActive}
          onFreeAnswer={onFreeAnswer}
        />
      )}
    </>
  );
}

function ReaderTopBar({
  game,
  questions,
  guesses,
  mood,
  busy,
  peekSecret,
  onToggleSecret,
  onStop,
}: {
  game: Game;
  questions: number;
  guesses: number;
  mood: string;
  busy: boolean;
  peekSecret: boolean;
  onToggleSecret: () => void;
  onStop: () => void;
}) {
  const remaining = maxGuesses - guesses;
  const progress = Math.min(100, (questions / maxQuestions) * 100);
  return (
    <div className="reader-seat">
      <div className="reader-seat-main">
        <div className="reader-partner">
          <div className="reader-portrait">
            <span className="reader-halo" aria-hidden="true" />
            <GameAvatar person={game.partner} />
          </div>
          <div className="reader-partner-text">
            <strong>{game.partner.name}</strong>
            <div className="reader-mood-row">
              <span className="reader-mood">{mood}</span>
              {busy && (
                <span className="reader-thinking-chip" aria-label="正在读心">
                  <i />
                  读心中
                </span>
              )}
              {busy && (
                <button type="button" className="reader-stop" onClick={onStop}>
                  停止
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="reader-meta">
          <div className="reader-meta-top">
            <span
              className="reader-hearts"
              role="img"
              aria-label={"剩余猜测 " + remaining + " 次"}
              data-critical={!game.result && remaining === 1 ? "true" : undefined}
            >
              {Array.from({ length: maxGuesses }, (_, i) => (
                <Life key={i} used={i >= remaining} />
              ))}
            </span>
            {game.secret && !game.result && (
              <button
                type="button"
                className="reader-seal"
                aria-expanded={peekSecret}
                aria-label={peekSecret ? "收起封存答案" : "偷看封存答案"}
                onClick={onToggleSecret}
              >
                <SealedLetter opened={peekSecret} />
              </button>
            )}
          </div>
          <span className="reader-track-count">
            提问 {questions} / {maxQuestions}
          </span>
        </div>
      </div>
      <div className="reader-progress" aria-hidden="true">
        <i style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}

function ChoiceDeck({
  service,
  guessing,
  disabled,
  freeAnswerActive,
  onFreeAnswer,
}: {
  service: MindReaderService;
  guessing: boolean;
  disabled: boolean;
  freeAnswerActive: boolean;
  onFreeAnswer: () => void;
}) {
  if (guessing) {
    return (
      <div className="reader-choices" data-kind="verdict" role="group" aria-label="判定猜测">
        {guessChoices.map((text) => (
          <button
            key={text}
            type="button"
            className="reader-choice"
            data-tone={tones[text]}
            disabled={disabled}
            onClick={() => service.send({ type: "verdict", text })}
          >
            <span className="reader-choice-mark" aria-hidden="true" />
            {text}
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className="reader-choices" data-kind="answer" role="group" aria-label="快捷回答">
      <div className="reader-choices-primary">
        {primaryChoices.map((text) => (
          <button
            key={text}
            type="button"
            className="reader-choice reader-choice-major"
            data-tone={tones[text]}
            disabled={disabled}
            onClick={() => service.send({ type: "answer", text })}
          >
            <span className="reader-choice-mark" aria-hidden="true" />
            {text}
          </button>
        ))}
      </div>
      <div className="reader-choices-secondary">
        {secondaryChoices.map((text) => (
          <button
            key={text}
            type="button"
            className="reader-choice reader-choice-minor"
            data-tone={tones[text]}
            disabled={disabled}
            onClick={() => service.send({ type: "answer", text })}
          >
            <span className="reader-choice-mark" aria-hidden="true" />
            {text}
          </button>
        ))}
        <button
          type="button"
          className="reader-choice reader-choice-free"
          aria-pressed={freeAnswerActive}
          disabled={disabled}
          onClick={onFreeAnswer}
        >
          <span className="reader-choice-pen" aria-hidden="true">
            ✎
          </span>
          自由回答
        </button>
      </div>
    </div>
  );
}

function PromptCard({
  type,
  eyebrow,
  text,
}: {
  type: "question" | "guess";
  eyebrow: string;
  text: string;
}) {
  return (
    <div
      className={
        type === "guess" ? "games-prompt games-guess reader-card" : "games-prompt reader-card"
      }
    >
      <span className="reader-card-eyebrow">{eyebrow}</span>
      <strong>{text}</strong>
    </div>
  );
}

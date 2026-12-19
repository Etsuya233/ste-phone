import type { Board } from "../mind-reader.ts";
import { maxGuesses, maxQuestions } from "../mind-reader.ts";
import type { Game } from "../game-records.ts";
import type { MindReaderService } from "../game-service.ts";
import { GameAvatar, Life, Oracle, SealedLetter } from "./game-art.tsx";
import { outcome, resultLines } from "./game-page.tsx";

const answerChoices = ["是", "否", "不确定", "部分符合"] as const;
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
  onLobby: () => void;
}

export function ReaderTable({
  service,
  game,
  board,
  phase,
  disabled,
  canReplay,
  onLobby,
}: ReaderTableProps) {
  const { pending, questions, guesses, expression } = board;
  const busy = phase === "thinking";
  const guessing = pending?.type === "guess";
  const status = game.result
    ? expression || "对局已结束"
    : busy
      ? "正在读心…"
      : pending
        ? expression || "等待你的回答…"
        : expression || "静静地注视着你";
  return (
    <>
      <section
        className="reader-table"
        data-busy={busy && !game.result}
        data-result={game.result ?? "playing"}
        aria-live="polite"
      >
        <ReaderHud
          category={game.category}
          questions={questions}
          guesses={guesses}
          ended={!!game.result}
        />
        <div className="reader-seat">
          <div className="reader-partner">
            <div className="reader-portrait">
              <span className="reader-halo" aria-hidden="true" />
              <GameAvatar person={game.partner} />
              <span className="reader-portrait-star" aria-hidden="true">
                ✦
              </span>
            </div>
            <div className="reader-partner-text">
              <span className="reader-role">读心者</span>
              <strong>{game.partner.name}</strong>
              <div className="reader-mood-row">
                <span className="reader-mood">{status}</span>
                {busy && !game.result && (
                  <button type="button" className="reader-stop" onClick={() => service.stop()}>
                    停止
                  </button>
                )}
              </div>
            </div>
          </div>
          <div className="reader-instrument">
            <Oracle thinking={busy && !game.result} />
            {game.secret && (
              <span className="reader-seal" role="img" aria-label="答案已封存">
                <SealedLetter />
              </span>
            )}
          </div>
        </div>
        {game.result ? (
          <ResultPlate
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
        <ChoiceDeck service={service} guessing={guessing} disabled={disabled} />
      )}
    </>
  );
}

function ChoiceDeck({
  service,
  guessing,
  disabled,
}: {
  service: MindReaderService;
  guessing: boolean;
  disabled: boolean;
}) {
  const choices = guessing ? guessChoices : answerChoices;
  return (
    <div
      className="reader-choices"
      data-kind={guessing ? "verdict" : "answer"}
      role="group"
      aria-label={guessing ? "判定猜测" : "快捷回答"}
    >
      {choices.map((text) => (
        <button
          key={text}
          type="button"
          className="reader-choice"
          data-tone={tones[text]}
          disabled={disabled}
          onClick={() => service.send({ type: guessing ? "verdict" : "answer", text })}
        >
          <span className="reader-choice-mark" aria-hidden="true" />
          {text}
        </button>
      ))}
    </div>
  );
}

function ReaderHud({
  category,
  questions,
  guesses,
  ended,
}: {
  category: Game["category"];
  questions: number;
  guesses: number;
  ended: boolean;
}) {
  const remaining = maxGuesses - guesses;
  return (
    <div className="reader-hud">
      <div className="reader-hud-top">
        <span className="reader-category">{category}</span>
        <span
          className="reader-hearts"
          role="img"
          aria-label={"剩余猜测 " + remaining + " 次"}
          data-critical={!ended && remaining === 1 ? "true" : undefined}
        >
          {Array.from({ length: maxGuesses }, (_, i) => (
            <Life key={i} used={i >= remaining} />
          ))}
        </span>
      </div>
      <div className="reader-track-row">
        <span className="reader-track" aria-hidden="true">
          {Array.from({ length: maxQuestions }, (_, i) => (
            <i key={i} data-spent={i < questions} />
          ))}
        </span>
        <span className="reader-track-count">
          提问 {questions} / {maxQuestions}
        </span>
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

function ResultPlate({
  game,
  board,
  canReplay,
  onReplay,
  onLobby,
}: {
  game: Game;
  board: Board;
  canReplay: boolean;
  onReplay: () => void;
  onLobby: () => void;
}) {
  const result = game.result!;
  return (
    <div className="reader-result" data-outcome={result}>
      <span className="reader-result-stars" aria-hidden="true">
        ✦ ✧ ✦
      </span>
      <strong className="reader-result-title">{outcome[result]}</strong>
      <span className="reader-result-line">{resultLines[result]}</span>
      <div className="reader-result-meta">
        <span>
          <b>{board.questions}</b> 个问题
        </span>
        <i aria-hidden="true">·</i>
        <span>
          <b>{board.guesses}</b> 次猜测
        </span>
      </div>
      {game.secret && (
        <div className="reader-reveal">
          <SealedLetter opened className="reader-reveal-letter" />
          <span className="reader-reveal-copy">
            <small>封存答案揭晓</small>
            <strong>{game.secret}</strong>
          </span>
        </div>
      )}
      <div className="reader-result-actions">
        {canReplay && (
          <button type="button" className="reader-again" onClick={onReplay}>
            再来一局
          </button>
        )}
        <button type="button" className="reader-lobby-return" onClick={onLobby}>
          回到大厅
        </button>
      </div>
    </div>
  );
}

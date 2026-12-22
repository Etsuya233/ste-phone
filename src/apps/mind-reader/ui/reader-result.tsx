import { useState } from "react";
import type { Board } from "../mind-reader.ts";
import type { Game } from "../game-records.ts";
import { SealedLetter } from "./game-art.tsx";
import { outcome, resultLines } from "./game-page.tsx";

export function ResultPlate({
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
  const [collapsed, setCollapsed] = useState(false);
  const result = game.result!;
  if (collapsed) {
    return (
      <div className="reader-result-bar" data-outcome={result}>
        <div className="reader-result-bar-copy">
          <strong>{outcome[result]}</strong>
          <span>
            {game.secret ? `答案：${game.secret}` : `${board.questions} 问 · ${board.guesses} 猜`}
          </span>
        </div>
        <div className="reader-result-bar-actions">
          <button
            type="button"
            className="reader-result-toggle"
            onClick={() => setCollapsed(false)}
          >
            展开
          </button>
          {canReplay && (
            <button type="button" className="reader-again" onClick={onReplay}>
              再来一局
            </button>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="reader-result" data-outcome={result}>
      <button
        type="button"
        className="reader-result-collapse"
        aria-label="收起结算卡片"
        onClick={() => setCollapsed(true)}
      >
        收起 ▴
      </button>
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

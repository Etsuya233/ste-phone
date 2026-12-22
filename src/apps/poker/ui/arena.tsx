import { useEffect, useState } from "react";
import type { PokerGame, PokerSnapshot, SeatStatus, TableEvent } from "../domain.ts";
import { formatPlay, MiniCardFan, PlayedHand, SeatAvatar } from "./playing-card.tsx";
import { Cards } from "./hand.tsx";
import type { Pile, TablePlayContext } from "./rounds.ts";
import type { Playback } from "./use-table-playback.ts";

export interface TableViewProps {
  game: PokerGame;
  viewer: number;
  state: PokerSnapshot;
  playback: Playback;
  playContext: TablePlayContext;
  onAgent: () => void;
  onChat: (seq: number) => void;
  onOpenLedger: () => void;
  restart: () => void;
}

export function actorName(game: PokerGame, seat: number) {
  return seat === game.human ? "你" : game.players[seat]!.name;
}

/** 顶部全景对手栏：左栏头像姓名余牌，右栏直接叠放该角色本轮打出的牌或「过」印章。 */
export function OpponentsStrip({
  game,
  viewer,
  state,
  playback,
  playContext,
  onAgent,
  onChat,
}: Pick<
  TableViewProps,
  "game" | "viewer" | "state" | "playback" | "playContext" | "onAgent" | "onChat"
>) {
  const { players, table, human, mode } = game;
  const { piles, previousPiles, leader } = playContext;
  const count = players.length;
  // 按顺时针顺序排列非视角席位：下家 -> (对家) -> 上家。
  const opponents = Array.from({ length: count - 1 }, (_, i) => (viewer + i + 1) % count);
  const [joinedAt] = useState(table.events.length);
  const latestSpeech = table.events.findLast(
    (e): e is Extract<TableEvent, { type: "say" }> =>
      e.type === "say" && e.seq > joinedAt && (human === null || e.seat !== human),
  );

  return (
    <section className="poker-opponents-area" aria-label="对手席位">
      <div className="poker-opponents-row" data-count={opponents.length}>
        {opponents.map((seat, idx) => {
          const curPile = piles.get(seat);
          const pile = curPile ?? previousPiles.get(seat);
          const stale = !curPile && !!pile;
          const status = state.seats[seat];
          const remaining = playback.hands[seat]!.length;
          const isCurrent = playback.current === seat && mode !== "finished";
          const isLead = !stale && leader === seat && !playback.gathering;
          const isPassed = !stale && !!curPile?.pass && !isLead;
          return (
            <div className="poker-opp-slot" key={players[seat]!.id}>
              {idx > 0 && (
                <span className="poker-flow-arrow" aria-hidden="true">
                  {table.rules.clockwise ? "›" : "‹"}
                </span>
              )}
              <OpponentCard
                game={game}
                seat={seat}
                remaining={remaining}
                status={status}
                pile={pile}
                stale={stale}
                isCurrent={isCurrent}
                isLead={isLead}
                isPassed={isPassed}
                onAgent={onAgent}
              />
            </div>
          );
        })}
      </div>
      {latestSpeech && mode !== "finished" && (
        <SpeechBanner key={latestSpeech.seq} game={game} speech={latestSpeech} onChat={onChat} />
      )}
    </section>
  );
}

function OpponentCard({
  game,
  seat,
  remaining,
  status,
  pile,
  stale,
  isCurrent,
  isLead,
  isPassed,
  onAgent,
}: {
  game: PokerGame;
  seat: number;
  remaining: number;
  status: SeatStatus | null | undefined;
  pile?: Pile;
  stale: boolean;
  isCurrent: boolean;
  isLead: boolean;
  isPassed: boolean;
  onAgent: () => void;
}) {
  const person = game.players[seat]!;
  const blocked = status?.phase === "paused" || status?.phase === "failed";
  const thinking = status?.phase === "thinking";
  const playDesc = pile?.play
    ? `，${stale ? "上轮" : ""}出了${pile.play.handType} ${formatPlay(pile.play)}`
    : pile?.pass
      ? `，${stale ? "上轮" : ""}过牌`
      : "";

  return (
    <button
      type="button"
      className="poker-opp-card"
      data-current={isCurrent}
      data-passed={isPassed}
      data-lead={isLead}
      title="查看座位与 Agent 状态"
      aria-label={`${seat + 1}座 ${person.name}，余 ${remaining} 张${playDesc}`}
      onClick={onAgent}
    >
      <div className="poker-opp-id">
        <SeatAvatar person={person} seat={seat} badge />
        <strong className="poker-opp-name">{person.name}</strong>
        <span className="poker-opp-sub">
          <span className="poker-opp-cards" data-single={remaining === 1}>
            {remaining === 1 ? "报单" : `${remaining}张`}
          </span>
          {thinking && <i className="poker-thinking" aria-label="思考中" />}
        </span>
      </div>

      <div className="poker-opp-play" data-stale={stale}>
        {pile?.play ? (
          <MiniCardFan play={pile.play} lead={isLead} passed={!!pile.pass} stale={stale} />
        ) : pile?.pass ? (
          <span className="poker-opp-pass-seal" data-stale={stale}>
            过
          </span>
        ) : (
          <span className="poker-opp-idle" aria-hidden="true">
            待出
          </span>
        )}
      </div>

      {blocked && game.mode !== "finished" && (
        <em className="poker-opp-tag" data-tone="error">
          {status?.phase === "failed" ? "失败" : "已停"}
        </em>
      )}
    </button>
  );
}

function SpeechBanner({
  game,
  speech,
  onChat,
}: {
  game: PokerGame;
  speech: Extract<TableEvent, { type: "say" }>;
  onChat: (seq: number) => void;
}) {
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    const duration = Math.min(12000, 4200 + speech.text.length * 140);
    const timer = window.setTimeout(() => setDismissed(true), duration);
    return () => window.clearTimeout(timer);
  }, [speech]);
  if (dismissed) {
    return null;
  }
  const speaker = game.players[speech.seat]!;
  return (
    <div className="poker-speech-banner">
      <button
        type="button"
        className="poker-speech-body"
        onClick={() => onChat(speech.seq)}
        title={speech.text}
      >
        <i className={`poker-seat-dot poker-seat-dot-${speech.seat}`} aria-hidden="true" />
        <strong>{speaker.name}：</strong>
        <span>{speech.text}</span>
      </button>
      <button
        type="button"
        className="poker-speech-close"
        aria-label="关闭发言提示"
        onClick={() => setDismissed(true)}
      >
        ×
      </button>
    </div>
  );
}

/** 左侧主出牌舞台：后景层叠被压掉的上一手，前景大号高亮当前待压牌面；清台后淡化留存上轮收尾牌。 */
export function FocalTable({
  game,
  state,
  playback,
  playContext,
  onAgent,
  onOpenLedger,
  restart,
}: TableViewProps) {
  const { table, mode, human } = game;
  const { winner, rules } = table;
  const { current, move, moving, gathering } = playback;
  const { piles, leader, previousPlay, lastClearedPlay } = playContext;
  const leadPlay = leader === undefined ? undefined : piles.get(leader)?.play;
  const phase = current === null ? undefined : state.seats[current]?.phase;
  const blocked = phase === "failed" || phase === "paused";
  const special = leadPlay && ["炸弹", "同花顺", "王炸"].includes(leadPlay.handType);

  const lastPass =
    !gathering && move?.type === "skip_turn" ? `${actorName(game, move.seat)} 过牌` : undefined;

  return (
    <section className="poker-focal" data-gather={gathering} aria-live="polite">
      {winner !== null ? (
        <div className="poker-result">
          <span className="poker-result-kicker">本局结算</span>
          <strong>{winner === human ? "你赢了" : `${actorName(game, winner)} 获胜`}</strong>
          <button className="poker-primary poker-result-btn" type="button" onClick={restart}>
            再来一局
          </button>
        </div>
      ) : (
        <>
          <button
            type="button"
            className="poker-turn-banner"
            data-blocked={blocked}
            data-my-turn={human !== null && current === human && mode === "running"}
            onClick={blocked ? onAgent : onOpenLedger}
          >
            <svg
              viewBox="0 0 24 24"
              aria-label={rules.clockwise ? "顺时针" : "逆时针"}
              data-clockwise={rules.clockwise}
            >
              <path d="M21 10a9 9 0 1 0-1.6 7M21 3v7h-7" />
            </svg>
            <span>
              {mode === "paused" ? "已暂停 · " : "轮到 "}
              {current !== null ? actorName(game, current) : ""}
              {blocked
                ? phase === "failed"
                  ? " 请求失败 ›"
                  : " 已停止 ›"
                : current === human
                  ? " 出牌"
                  : ""}
            </span>
            {phase === "thinking" && mode === "running" && (
              <i className="poker-thinking" aria-label="思考中" />
            )}
          </button>

          <div className="poker-focal-stage">
            {!state.models.selected ? (
              <div className="poker-felt-empty poker-felt-empty--warn">
                <strong>模型 API 不可用</strong>
                <span>请返回大厅重新选择可用 API</span>
              </div>
            ) : gathering ? (
              <div className="poker-felt-empty poker-felt-gather">
                <strong>全员过牌 · 清台</strong>
                <span>下一手自由出牌</span>
              </div>
            ) : leadPlay ? (
              <div className="poker-focal-stack" data-has-prev={!!previousPlay}>
                {previousPlay && (
                  <div
                    className="poker-prev-pile"
                    aria-label={`上一手 ${actorName(game, previousPlay.seat)} ${previousPlay.handType} ${formatPlay(previousPlay)}`}
                  >
                    <div className="poker-prev-meta">
                      <i
                        className={`poker-seat-dot poker-seat-dot-${previousPlay.seat}`}
                        aria-hidden="true"
                      />
                      <span>{actorName(game, previousPlay.seat)}</span>
                      <em>{previousPlay.handType}</em>
                    </div>
                    <PlayedHand play={previousPlay} key={previousPlay.seq} />
                  </div>
                )}
                <button
                  type="button"
                  className="poker-focal-pile"
                  data-special={special}
                  data-enter={moving && move?.seq === leadPlay.seq}
                  onClick={onOpenLedger}
                  aria-label={`${actorName(game, leadPlay.seat)} ${leadPlay.handType} ${formatPlay(leadPlay)}`}
                >
                  <div className="poker-lead-meta">
                    <i
                      className={`poker-seat-dot poker-seat-dot-${leadPlay.seat}`}
                      aria-hidden="true"
                    />
                    <span>{actorName(game, leadPlay.seat)}</span>
                    <strong data-special={special}>{leadPlay.handType}</strong>
                  </div>
                  <PlayedHand play={leadPlay} key={leadPlay.seq} />
                </button>
              </div>
            ) : (
              <div className="poker-empty-wrap">
                <div className="poker-felt-empty">
                  <strong>{!move && rules.requireDiamondFour ? "首手须带 ♦4" : "自由出牌"}</strong>
                  <span>{rules.clockwise ? "顺时针轮转" : "逆时针轮转"}</span>
                </div>
                {lastClearedPlay && (
                  <button
                    type="button"
                    className="poker-cleared-ref"
                    onClick={onOpenLedger}
                    aria-label={`上一轮收尾 ${actorName(game, lastClearedPlay.seat)} ${lastClearedPlay.handType}`}
                  >
                    <span className="poker-cleared-label">
                      上轮 · {actorName(game, lastClearedPlay.seat)}
                    </span>
                    <MiniCardFan play={lastClearedPlay} stale />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="poker-focal-foot">
            {lastPass && (
              <span key={move?.seq} className="poker-pass-flash">
                {lastPass}
              </span>
            )}
          </div>
        </>
      )}
    </section>
  );
}

export function SpectatorHands({
  game,
  viewer,
  follow,
}: {
  game: PokerGame;
  viewer: number;
  follow: (seat: number) => void;
}) {
  return (
    <div className="poker-scroll poker-hands">
      {game.players.map((p, seat) => (
        <section key={p.id}>
          <button type="button" onClick={() => follow(seat)} aria-pressed={viewer === seat}>
            <SeatAvatar person={p} seat={seat} badge />
            <strong>{p.name}</strong>
            <span>{game.table.hands[seat]!.length} 张</span>
            <span>{seat === viewer ? "当前视角" : "跟随"}</span>
          </button>
          <Cards cards={game.table.hands[seat]!} />
        </section>
      ))}
    </div>
  );
}

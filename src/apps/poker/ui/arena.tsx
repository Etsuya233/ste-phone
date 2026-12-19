import { useEffect, useState, type CSSProperties } from "react";
import type { PokerGame, PokerSnapshot, SeatStatus, TableEvent } from "../domain.ts";
import { formatPlay, PlayedHand, SeatAvatar } from "./playing-card.tsx";
import { Cards } from "./hand.tsx";
import { currentRound, position, turnPath, type Pile } from "./rounds.ts";
import type { Playback } from "./use-table-playback.ts";

interface ArenaProps {
  game: PokerGame;
  viewer: number;
  state: PokerSnapshot;
  playback: Playback;
  onAgent: () => void;
  onChat: (seq: number) => void;
  onHistory: () => void;
  restart: () => void;
}

export function Arena(props: ArenaProps) {
  const { game, viewer, state, playback, onAgent, onChat, onHistory } = props;
  const { table, players } = game;
  const { current, move, moving, gathering } = playback;
  const [joinedAt] = useState(table.events.length);
  const { piles, leader } = currentRound(table.events, move?.seq ?? 0, gathering);
  return (
    <div className="poker-arena" data-gather={gathering}>
      {moving && move && current !== null && (
        <i
          className="poker-trail"
          key={move.seq}
          aria-hidden="true"
          style={
            turnPath(
              move.seat,
              current,
              viewer,
              players.length,
              table.rules.clockwise,
            ) as CSSProperties
          }
        />
      )}
      {players.map((p, seat) => {
        const side = position(seat, viewer, players.length);
        const pile = piles.get(seat);
        const speech = table.events.findLast((e) => e.seat === seat && e.type === "say");
        return (
          <div className={`poker-place poker-${side}`} key={p.id} data-seat={seat}>
            <div className="poker-seat" data-current={current === seat}>
              {seat !== viewer && (
                <Seat
                  game={game}
                  seat={seat}
                  remaining={playback.hands[seat]!.length}
                  status={state.seats[seat]!}
                  onAgent={onAgent}
                />
              )}
              {speech?.type === "say" && speech.seq > joinedAt && game.mode !== "finished" && (
                <Bubble key={speech.seq} speech={speech} onChat={onChat} />
              )}
            </div>
            {pile && (
              <PlayedCards
                pile={pile}
                lead={leader === seat}
                actor={seatLabel(game, seat)}
                animate={moving && move?.seat === seat}
                onHistory={onHistory}
              />
            )}
          </div>
        );
      })}
      <Center {...props} lead={leader === undefined ? undefined : piles.get(leader)!.play} />
    </div>
  );
}

function seatLabel(game: PokerGame, seat: number) {
  return seat === game.human ? "你" : `${seat + 1} · ${game.players[seat]!.name}`;
}

function Seat({
  game,
  seat,
  remaining,
  status,
  onAgent,
}: {
  game: PokerGame;
  seat: number;
  remaining: number;
  status: SeatStatus;
  onAgent: () => void;
}) {
  const blocked = status.phase === "paused" || status.phase === "failed";
  return (
    <button
      type="button"
      className="poker-person"
      title="查看座位和 Agent 状态"
      onClick={onAgent}
      aria-label={`${seatLabel(game, seat)}，余 ${remaining} 张，查看 Agent`}
    >
      <SeatAvatar person={game.players[seat]!} seat={seat} />
      <span className="poker-seat-copy">
        <strong>{seatLabel(game, seat)}</strong>
        <span data-single={remaining === 1}>
          {remaining === 1 ? "报单" : remaining + " 张"}
          {status.phase === "thinking" && <i className="poker-thinking" aria-label="思考中" />}
        </span>
        {blocked && game.mode !== "finished" && (
          <small>{status.phase === "failed" ? "请求失败" : "已停止"}</small>
        )}
      </span>
    </button>
  );
}

function Bubble({
  speech,
  onChat,
}: {
  speech: Extract<TableEvent, { type: "say" }>;
  onChat: (seq: number) => void;
}) {
  const [expired, expire] = useState(false);
  useEffect(() => {
    const duration = Math.min(12000, 3500 + speech.text.length * 140);
    const timer = window.setTimeout(() => expire(true), duration);
    return () => window.clearTimeout(timer);
  }, [speech]);
  if (expired) {
    return null;
  }
  return (
    <button
      type="button"
      className="poker-bubble"
      title={speech.text}
      onClick={() => onChat(speech.seq)}
    >
      <span>{speech.text}</span>
    </button>
  );
}

function PlayedCards({
  pile,
  lead,
  actor,
  animate,
  onHistory,
}: {
  pile: Pile;
  lead: boolean;
  actor: string;
  animate: boolean;
  onHistory: () => void;
}) {
  const { play, pass } = pile;
  const special = play && ["炸弹", "同花顺", "王炸"].includes(play.handType);
  const detail = play ? `${play.handType} ${formatPlay(play)}` : "";
  return (
    <button
      type="button"
      className="poker-pile"
      data-lead={lead}
      data-special={special}
      data-enter={animate && !pass}
      onClick={onHistory}
      aria-label={`${actor} ${detail}${pass ? " 过牌" : ""}，查看出牌记录`}
    >
      {play && <PlayedHand play={play} key={play.seq} />}
      {pass && (
        <strong key={pass.seq} className="poker-pass" data-enter={animate}>
          过
        </strong>
      )}
    </button>
  );
}

function Center({
  game,
  state,
  playback,
  onAgent,
  onHistory,
  restart,
  lead,
}: ArenaProps & { lead?: Pile["play"] }) {
  const { winner, rules } = game.table;
  const { current, move, gathering } = playback;
  const phase = current === null ? undefined : state.seats[current]?.phase;
  const blocked = phase === "failed" || phase === "paused";
  const direction = rules.clockwise ? "顺时针" : "逆时针";
  const opening = !move && rules.requireDiamondFour ? "首手须带 ♦4" : "自由出牌";
  const last = lead ? `${seatLabel(game, lead.seat)} · ${lead.handType}` : opening;
  return (
    <div className="poker-center" aria-live="polite">
      {winner !== null ? (
        <div className="poker-result">
          <strong>{winner === game.human ? "你赢了" : `${seatLabel(game, winner)} 获胜`}</strong>
          <button className="poker-primary" type="button" onClick={restart}>
            再来一局
          </button>
        </div>
      ) : (
        <>
          <button
            type="button"
            className="poker-turn"
            data-blocked={blocked}
            title={blocked ? "查看 Agent" : direction + " · 查看出牌记录"}
            onClick={blocked ? onAgent : onHistory}
          >
            <svg viewBox="0 0 24 24" aria-label={direction} data-clockwise={rules.clockwise}>
              <path d="M21 10a9 9 0 1 0-1.6 7M21 3v7h-7" />
            </svg>
            <span>
              {game.mode === "paused" ? "已暂停 · " : "轮到"}
              {seatLabel(game, current!)}
              {blocked ? (phase === "failed" ? " 请求失败 ›" : " 已停止 ›") : "出牌"}
            </span>
          </button>
          <span className="poker-combo">
            {!state.models.selected ? "请回大厅重选 API" : gathering ? "清台" : last}
          </span>
        </>
      )}
    </div>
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
            <SeatAvatar person={p} seat={seat} />
            <strong>{seatLabel(game, seat)}</strong>
            <span>{game.table.hands[seat]!.length} 张</span>
            <span>{seat === viewer ? "当前视角" : "跟随"}</span>
          </button>
          <Cards cards={game.table.hands[seat]!} />
        </section>
      ))}
    </div>
  );
}

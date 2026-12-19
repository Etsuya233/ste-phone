import type { PokerGame, PokerSnapshot, SeatStatus } from "../domain.ts";
import { PlayingCard, SeatAvatar } from "./playing-card.tsx";
import { Cards } from "./hand.tsx";

interface ArenaProps {
  game: PokerGame;
  viewer: number;
  state: PokerSnapshot;
  onAgent: () => void;
  onChat: () => void;
  restart: () => void;
}

export function Arena({ game, viewer, state, onAgent, onChat, restart }: ArenaProps) {
  const { table, players } = game;
  const next = (viewer + 1) % players.length;
  const last = (viewer + players.length - 1) % players.length;
  return (
    <div className="poker-arena">
      {players.map(
        (p, seat) =>
          seat !== viewer && (
            <Seat
              key={p.id}
              game={game}
              seat={seat}
              position={seat === next ? "left" : seat === last ? "right" : "top"}
              status={state.seats[seat]!}
              onAgent={onAgent}
              onChat={onChat}
            />
          ),
      )}
      <div className="poker-center" aria-live="polite">
        {table.winner !== null ? (
          <div className="poker-result">
            <strong>
              {table.winner === game.human ? "你赢了" : `${seatLabel(game, table.winner)} 获胜`}
            </strong>
            {table.target && <Target game={game} />}
            <button className="poker-primary" type="button" onClick={restart}>
              再来一局
            </button>
          </div>
        ) : (
          <>
            {table.target ? (
              <Target game={game} />
            ) : (
              <div className="poker-open">
                <span aria-hidden="true">♠ ♥ ♣ ♦</span>
                <strong>{table.turnId === 0 ? "首手出牌" : "自由出牌"}</strong>
                <span>
                  {table.turnId === 0 && table.rules.requireDiamondFour
                    ? "须带实体 ♦4"
                    : "可出任意合法牌型"}
                </span>
              </div>
            )}
            <Turn game={game} state={state} onAgent={onAgent} />
          </>
        )}
      </div>
    </div>
  );
}

function seatLabel(game: PokerGame, seat: number) {
  return seat === game.human ? "你" : `${seat + 1} · ${game.players[seat]!.name}`;
}

function Seat({
  game,
  seat,
  position,
  status,
  onAgent,
  onChat,
}: {
  game: PokerGame;
  seat: number;
  position: "left" | "top" | "right";
  status: SeatStatus;
  onAgent: () => void;
  onChat: () => void;
}) {
  const { table, players } = game;
  const person = players[seat]!;
  // 本人行动后收起发言，旧消息仍在牌桌记录中。
  const latest =
    game.mode === "finished" ? undefined : table.events.findLast((e) => e.seat === seat);
  const last = table.events[table.turnId - 1];
  const paused = status.phase === "paused" || status.phase === "failed";
  const detail = paused
    ? status.phase === "failed"
      ? "请求失败"
      : "已停止"
    : last?.seat === seat && last.type === "skip_turn"
      ? "过牌"
      : status.phase === "thinking"
        ? "思考中"
        : "";
  return (
    <div className={`poker-seat poker-${position}`} data-current={table.turn === seat}>
      <button
        type="button"
        className="poker-person"
        title="查看座位和 Agent 状态"
        onClick={onAgent}
        aria-label={`${seatLabel(game, seat)}，余 ${table.hands[seat]!.length} 张，查看 Agent`}
      >
        <SeatAvatar person={person} seat={seat} />
        <span className="poker-seat-copy">
          <strong>{seatLabel(game, seat)}</strong>
          <span>{table.hands[seat]!.length} 张</span>
          {detail && game.mode !== "finished" && <small data-failed={paused}>{detail}</small>}
        </span>
      </button>
      {latest?.type === "say" && (
        <button type="button" className="poker-bubble" title={latest.text} onClick={onChat}>
          {latest.text}
        </button>
      )}
    </div>
  );
}

function Turn({ game, state, onAgent }: Pick<ArenaProps, "game" | "state" | "onAgent">) {
  const turn = game.table.turn!;
  const phase = state.seats[turn]?.phase;
  const label = seatLabel(game, turn);
  const blocked = phase === "failed" || phase === "paused";
  return (
    <div className="poker-turn">
      {blocked ? (
        <button type="button" onClick={onAgent}>
          {label} {phase === "failed" ? "请求失败" : "已停止"} ›
        </button>
      ) : (
        <span>
          {game.mode === "paused" ? "已暂停 · " : "轮到"}
          {label}出牌
        </span>
      )}
      {!state.models.selected && <small>请回大厅重选 API</small>}
    </div>
  );
}

function Target({ game }: { game: PokerGame }) {
  const play = game.table.target!;
  return (
    <>
      <div className="poker-combo">
        {seatLabel(game, play.seat)} · {play.handType}
      </div>
      <div className="poker-target">
        {play.cards.map((card) => (
          <PlayingCard key={card} card={card} as={play.wildcards?.[card]} />
        ))}
      </div>
    </>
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

import type { PokerSnapshot, Table } from "./domain.ts";

function waitingSeats({ game, seats }: PokerSnapshot, visible: boolean) {
  if (!game || game.mode !== "running" || game.table.turn === null) {
    return [];
  }
  const turn = game.table.turn;
  if (turn === game.human ? !visible : seats[turn]?.phase !== "thinking") {
    return [];
  }
  const candidates: number[] = [];
  for (const [seat, status] of seats.entries()) {
    if (seat === turn || !status) {
      continue;
    }
    if (status.phase === "thinking") {
      return [];
    }
    if (status.phase === "idle") {
      candidates.push(seat);
    }
  }
  return candidates;
}

/** 整桌只等一次。每次行动都会换一份 table，出牌者自己的查询和请求进度不重置等待。 */
export class IdleWakeup {
  #candidates: number[] = [];
  #pending?: { table: Table; timer: ReturnType<typeof setTimeout> };

  sync(snapshot: PokerSnapshot, visible: boolean, wake: (seat: number) => void) {
    this.#candidates = waitingSeats(snapshot, visible);
    const table = snapshot.game?.table;
    if (this.#pending && (this.#pending.table !== table || !this.#candidates.length)) {
      clearTimeout(this.#pending.timer);
      this.#pending = undefined;
    }
    if (!table || !this.#candidates.length || this.#pending) {
      return;
    }
    const timer = setTimeout(
      () => {
        this.#pending = undefined;
        const candidates = this.#candidates;
        wake(candidates[Math.floor(Math.random() * candidates.length)]!);
      },
      5000 + Math.random() * 10000,
    );
    this.#pending = { table, timer };
  }
}

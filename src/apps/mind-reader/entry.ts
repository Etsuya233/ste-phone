import type { GameEntry, GameOverview, MatchSummary } from "../game-center/public.ts";
import type { MindReaderService } from "./game-service.ts";
import type { Game } from "./game-records.ts";
import { inspectGame } from "./mind-reader.ts";

export function summarize(game: Game): MatchSummary {
  const { questions, guesses } = inspectGame(game);
  const won = game.result === "won" || game.result === "partnerResigned";
  return {
    id: game.id,
    createdAt: game.createdAt,
    finishedAt: game.finishedAt,
    player: game.player,
    opponent: game.partner,
    result: game.result ? (won ? "win" : "loss") : undefined,
    detail: game.category + " · " + questions + " 问 " + guesses + " 猜",
  };
}

export class MindReaderEntry implements GameEntry {
  readonly id = "mind-reader";
  readonly service: MindReaderService;
  readonly activity: MindReaderService["activity"];
  #source?: ReturnType<MindReaderService["getSnapshot"]>;
  #overview?: GameOverview;
  // 只有从中心明确打开时才重置游戏导航，切到后台再回来保留原页面。
  launchKey = 0;
  target?: { page: "play" | "review"; id: string };

  constructor(service: MindReaderService) {
    this.service = service;
    this.activity = service.activity;
  }
  open() {
    this.service.open();
  }
  subscribe = (listener: () => void) => this.service.subscribe(listener);
  getSnapshot = (): GameOverview => {
    const state = this.service.getSnapshot();
    if (this.#source !== state || !this.#overview) {
      const matches =
        this.#overview && this.#source?.games === state.games
          ? this.#overview.matches
          : state.games.map(summarize);
      this.#source = state;
      this.#overview = {
        scopeKey: state.scopeKey,
        loading: state.phase === "loading",
        error: state.scopeKey ? null : state.error,
        matches,
      };
    }
    return this.#overview;
  };
  launch(matchId?: string) {
    const game = this.service.getSnapshot().games.find((item) => item.id === matchId);
    this.target = game ? { page: game.result ? "review" : "play", id: game.id } : undefined;
    this.launchKey++;
    if (game && !game.result) {
      this.service.resume();
    }
  }
  quit() {
    this.#overview = undefined;
    this.#source = undefined;
    this.target = undefined;
    this.service.quit();
  }
}

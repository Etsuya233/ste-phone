import type { ChatContext } from "../../core/chat/public.ts";
import type { DataScope } from "../data-source/public.ts";
import { GameActivity, type GameRun } from "./agent-activity.ts";
import { GameHistory } from "./agent-history.ts";
import { decideMove } from "./mind-reader-agent.ts";
import { gameModels, watchGameModels, type GameAgentDependencies } from "./game-agent.ts";
import {
  newGame,
  type Setup,
  type Game,
  type GamePerson,
  type GameStorage,
  type PlayerEvent,
  type TurnTrigger,
} from "./game-records.ts";
import { inspectGame, moveLabels, playMoves, respond, type Move } from "./mind-reader.ts";
import { GameSession } from "./session.ts";

interface GameDependencies extends GameAgentDependencies {
  chat: ChatContext;
  storage: GameStorage;
}
interface Snapshot {
  models: ReturnType<typeof gameModels>;
  activity: readonly GameRun[];
  scopeKey: string | null;
  people: GamePerson[];
  games: Game[];
  phase: "loading" | "idle" | "thinking" | "playing" | "saving";
  error: string | null;
  canRetry: boolean;
  wakeScheduled: boolean;
}
interface GameScope {
  query: DataScope;
  chatId: string;
  space: string;
}
function initial(deps: GameDependencies): Snapshot {
  return {
    models: gameModels(deps),
    activity: [],
    scopeKey: null,
    people: [],
    games: [],
    phase: "loading",
    error: null,
    canRetry: false,
    wakeScheduled: false,
  };
}

export class GameService {
  readonly #deps: GameDependencies;
  readonly #listeners = new Set<() => void>();
  readonly #session: GameSession<Move, PlayerEvent["type"]>;
  #snapshot: Snapshot;
  #opened = false;
  #generation = 0;
  #binding = "";
  #scope?: GameScope;
  #retry?: () => void;
  readonly #history = new GameHistory();
  readonly #activity = new GameActivity((activity) => this.#publish({ activity }));
  #saving?: Promise<void>;

  constructor(deps: GameDependencies) {
    this.#deps = deps;
    this.#snapshot = initial(deps);
    this.#session = new GameSession<Move, PlayerEvent["type"]>({
      started: (trigger, signal) => this.#activity.start(this.#current().id, trigger, signal),
      status: (phase, wakeScheduled) => {
        if (phase === "idle") {
          this.#activity.finish("completed");
        }
        this.#publish({ phase, wakeScheduled, error: null });
      },
      failed: (error, retry) => {
        this.#activity.finish(
          "failed",
          this.#snapshot.phase === "saving" ? "动作保存失败" : "本轮决策失败",
        );
        this.#failed(error, retry);
      },
      decide: (trigger, signal) => this.#decide(trigger, signal),
      commit: async (moves) => {
        const next = playMoves(this.#current(), moves);
        await this.#save(next);
        if (this.#snapshot.games[0] === next) {
          this.#history.committed(moves, next.events.length);
          for (const move of moves) {
            this.#activity.action(
              moveLabels[move.type],
              move.type === "resign" ? undefined : move.text,
            );
          }
          if (next.result) {
            this.#history.reset();
          }
        }
      },
    });
    deps.chat.subscribe(() => this.reload());
    deps.data.subscribe(() => this.#checkSource());
    watchGameModels(deps, (models, changed) => {
      const { phase, wakeScheduled } = this.#snapshot;
      if (changed && (phase === "thinking" || phase === "playing" || wakeScheduled)) {
        this.stop();
      }
      this.#publish({ models });
    });
  }

  setRequestLimit(limit: number | null) {
    this.#deps.modelPreference.setRequestLimit(limit);
  }

  selectModel(id: string) {
    if (this.canQuit()) {
      this.#deps.modelPreference.select(id);
    }
  }

  getSnapshot = () => this.#snapshot;
  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
  #publish(fields: Partial<Snapshot>) {
    this.#snapshot = { ...this.#snapshot, ...fields, canRetry: !!this.#retry };
    for (const listener of this.#listeners) {
      listener();
    }
  }

  open() {
    if (this.#opened) {
      return;
    }
    this.#opened = true;
    this.reload();
  }
  canQuit() {
    return !this.#saving && this.#snapshot.phase !== "saving";
  }
  quit() {
    this.#opened = false;
    this.#reset();
  }
  #reset() {
    this.#session.cancel();
    this.#scope = undefined;
    this.#retry = undefined;
    this.#history.reset();
    this.#activity.clear();
    this.#generation++;
    this.#publish(initial(this.#deps));
  }

  reload() {
    if (!this.#opened) {
      return;
    }
    this.#binding = "";
    this.#checkSource();
  }
  #checkSource() {
    if (!this.#opened) {
      return;
    }
    const { chat, data } = this.#deps;
    const chatId = chat.getSnapshot()?.id;
    const { context, revision, characterRevision, sourceId } = data.getSnapshot();
    const { chatIdentity, scopeId, available } = context;
    const binding = JSON.stringify([
      chatId,
      chatIdentity,
      scopeId,
      available,
      sourceId,
      revision,
      characterRevision,
    ]);
    if (this.#binding === binding) {
      return;
    }
    this.#binding = binding;
    this.#reset();
    if (!chatId || !chatIdentity || !scopeId || !available) {
      this.#publish({ phase: "idle", error: context.message || "请打开有 Memory 人物资料的聊天" });
      return;
    }
    void this.#load(chatId, { chatIdentity, scopeId }, this.#generation);
  }
  async #load(chatId: string, query: DataScope, generation: number) {
    const { data, storage } = this.#deps;
    try {
      // 切回原聊天前等已提交的写入结束，旧请求不能发布到新一代页面。
      if (this.#saving) {
        await this.#saving.catch(() => undefined);
      }
      if (this.#generation !== generation) {
        return;
      }
      const [identity, profiles] = await Promise.all([
        data.identity(query),
        data.readCharacters(query),
      ]);
      if (this.#generation !== generation) {
        return;
      }
      const space = JSON.stringify([identity.sourceId, identity.stableScopeId]);
      const games = storage.read(chatId, space)?.games ?? [];
      const people = profiles.map(({ id, name, avatar }) => ({ id, name, avatar }));
      this.#scope = { chatId, space, query };
      this.#publish({ people, games, scopeKey: JSON.stringify([chatId, space]), phase: "idle" });
    } catch (error) {
      if (this.#generation === generation) {
        this.#failed(error);
      }
    }
  }

  #current(): Game {
    const game = this.#snapshot.games[0];
    if (!game || game.result) {
      throw new Error("当前没有进行中的对局");
    }
    return game;
  }

  start(setup: Setup) {
    if (!this.#snapshot.models.selected) {
      throw new Error("请先在游戏室选择 API");
    }
    const { people, games } = this.#snapshot;
    if (!this.#scope || !this.canQuit() || games.some((g) => !g.result)) {
      throw new Error("请先完成当前对局");
    }
    const game = newGame(people, setup);
    this.#activity.clear();
    void this.#submit(game, "start");
    return game.id;
  }
  send(input: PlayerEvent) {
    if (!this.#scope || !this.canQuit() || !this.#snapshot.models.selected) {
      return;
    }
    const game = this.#current();
    void this.#submit(respond(game, input), input.type);
  }
  resign() {
    if (this.#scope && this.canQuit()) {
      void this.#submit({ ...this.#current(), result: "resigned" });
    }
  }
  resume() {
    if (this.#snapshot.phase !== "idle" || this.#retry || !this.#snapshot.models.selected) {
      return;
    }
    if (!inspectGame(this.#current()).pending) {
      void this.#session.dispatch("resume");
    }
  }
  stop() {
    if (!this.canQuit()) {
      return;
    }
    this.#session.cancel();
    this.#retry = this.#snapshot.wakeScheduled
      ? undefined
      : () => void this.#session.dispatch("resume");
    this.#publish({ phase: "idle", wakeScheduled: false, error: null });
  }
  retry() {
    const action = this.#retry;
    this.#retry = undefined;
    action?.();
  }

  async #submit(game: Game, trigger?: TurnTrigger) {
    this.#session.cancel();
    this.#retry = undefined;
    const scope = this.#scope;
    try {
      await this.#save(game);
      if (scope !== this.#scope) {
        return;
      }
      if (game.result || !trigger) {
        this.#history.reset();
        this.#publish({ phase: "idle" });
      } else {
        void this.#session.dispatch(trigger);
      }
    } catch (error) {
      if (scope === this.#scope) {
        this.#failed(error, () => void this.#submit(game, trigger));
      }
    }
  }

  async #save(game: Game) {
    const scope = this.#scope;
    if (!scope || this.#saving) {
      throw new Error("无法在当前范围保存对局");
    }
    const games = [game, ...this.#snapshot.games.filter((g) => g.id !== game.id)];
    this.#publish({ phase: "saving", error: null, wakeScheduled: false });
    const task = this.#deps.storage.write(scope.chatId, scope.space, { version: 1, games });
    this.#saving = task;
    try {
      await task;
      if (scope === this.#scope) {
        this.#publish({ games });
      }
    } finally {
      this.#saving = undefined;
    }
  }

  async #decide(trigger: TurnTrigger, signal: AbortSignal) {
    const game = this.#current();
    if (!this.#scope) {
      throw new Error("请先选择聊天");
    }
    const partner = this.#snapshot.people.find((p) => p.id === game.partner.id);
    const player = this.#snapshot.people.find((p) => p.id === game.player.id);
    if (!partner || !player) {
      throw new Error("参与人物已不在当前资料中，可以认输后重新选择人物");
    }
    return decideMove(this.#deps, { ...game, partner, player }, trigger, signal, {
      scope: this.#scope.query,
      history: this.#history,
      activity: this.#activity,
    });
  }

  #failed(error: unknown, retry?: () => void) {
    this.#retry = retry;
    this.#publish({
      phase: "idle",
      wakeScheduled: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

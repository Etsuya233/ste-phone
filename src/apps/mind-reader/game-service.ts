import type { ChatContext } from "../../core/chat/public.ts";
import type { DataAppPublic, DataScope } from "../data-source/public.ts";
import { decideMove } from "./mind-reader-agent.ts";
import { GameSession, type Retry } from "./game-session.ts";
import { GameHistory } from "./game-history.ts";
import { readRoster, watchReaderModels, type GameScope } from "./game-data.ts";
import { gameModels, type ModelSource } from "../game-center/public.ts";
import type { AiTransport } from "../../core/ai/public.ts";
import {
  newGame,
  type Setup,
  type Game,
  type GamePerson,
  type GameStorage,
  type PlayerEvent,
  type TurnTrigger,
} from "./game-records.ts";
import { inspectGame, playMoves, respond } from "./mind-reader.ts";

interface GameDependencies extends ModelSource {
  transport: AiTransport;
  data: DataAppPublic;
  chat: ChatContext;
  storage: GameStorage;
}
interface Snapshot {
  models: ReturnType<typeof gameModels>;
  saving: boolean;
  scopeKey: string | null;
  people: GamePerson[];
  games: Game[];
  phase: "loading" | "idle" | "thinking" | "playing";
  error: string | null;
  retry?: Retry;
  wakeScheduled: boolean;
}
function initial(deps: GameDependencies): Snapshot {
  return {
    models: gameModels(deps),
    saving: false,
    scopeKey: null,
    people: [],
    games: [],
    phase: "loading",
    error: null,
    retry: undefined,
    wakeScheduled: false,
  };
}

export class MindReaderService {
  readonly #deps: GameDependencies;
  readonly preferences: GameDependencies["modelPreference"];
  readonly #listeners = new Set<() => void>();
  readonly #session: GameSession;
  #snapshot: Snapshot;
  #opened = false;
  #generation = 0;
  #binding = "";
  #version = "";
  #scope?: GameScope;
  readonly #history = new GameHistory();
  readonly activity: GameSession["activity"];
  #saving?: Promise<void>;

  constructor(deps: GameDependencies) {
    this.#deps = deps;
    this.preferences = deps.modelPreference;
    this.#snapshot = initial(deps);
    this.#session = new GameSession({
      status: (phase, wakeScheduled) =>
        this.#publish({ phase, wakeScheduled, retry: undefined, error: null }),
      paused: () => this.#paused(),
      failed: (error, retry) => this.#failed(error, retry),
      decide: (trigger, signal) => this.#decide(trigger, signal),
      commit: (moves) => this.#save(playMoves(this.#current(), moves)),
    });
    this.activity = this.#session.activity;
    deps.chat.subscribe(() => this.reload());
    deps.data.subscribe(() => this.#checkSource());
    watchReaderModels(deps, (models, changed) => {
      if (changed) {
        this.#history.reset();
        this.stop();
      }
      this.#publish({ models });
    });
  }

  selectModel(id: string | null) {
    if (this.canQuit()) {
      this.#deps.modelPreference.setOverride(this.#deps.appId, id);
    }
  }

  getSnapshot = () => this.#snapshot;
  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
  #publish(fields: Partial<Snapshot>) {
    this.#snapshot = { ...this.#snapshot, ...fields };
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
    return !this.#saving && !this.#snapshot.saving;
  }
  quit() {
    this.#opened = false;
    this.#reset();
  }
  #reset() {
    this.#session.cancel();
    this.#scope = undefined;
    this.#history.reset();
    this.activity.clear();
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
    const binding = JSON.stringify([chatId, chatIdentity, scopeId, available, sourceId]);
    const version = JSON.stringify([revision, characterRevision]);
    if (binding === this.#binding && version === this.#version) {
      return;
    }
    this.#version = version;
    if (binding === this.#binding && this.#scope) {
      // 同一空间刷新人物只替换名单，不中断对局或丢弃运行记录。
      void this.#load(this.#scope.chatId, this.#scope.query, ++this.#generation);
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
      const { people, space } = await readRoster(data, query);
      if (this.#generation !== generation) {
        return;
      }
      if (this.#scope?.space === space) {
        this.#publish({ people });
        return;
      }
      const games = storage.read(chatId, space)?.games ?? [];
      if (this.#scope) {
        this.#reset();
      }
      this.#scope = { chatId, space, query };
      this.#publish({ people, games, scopeKey: JSON.stringify([chatId, space]), phase: "idle" });
    } catch (error) {
      if (this.#generation === generation) {
        if (this.#scope) {
          this.#publish({ error: error instanceof Error ? error.message : String(error) });
        } else {
          this.#failed(error);
        }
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
      throw new Error("请先在读心术选择 API");
    }
    const { people, games } = this.#snapshot;
    if (!this.#scope || !this.canQuit() || games.some((g) => !g.result)) {
      throw new Error("请先完成当前对局");
    }
    const game = newGame(people, setup);
    this.#history.reset();
    this.activity.clear();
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
    if (
      this.#snapshot.phase !== "idle" ||
      this.#snapshot.saving ||
      this.#snapshot.retry ||
      !this.#snapshot.models.selected
    ) {
      return;
    }
    if (!inspectGame(this.#current()).pending) {
      void this.#session.dispatch("resume", this.#current().id);
    }
  }
  stop() {
    this.#session.pause();
  }

  #paused() {
    const { phase, wakeScheduled, games, saving } = this.#snapshot;
    if (phase !== "thinking" && phase !== "playing" && !wakeScheduled) {
      return;
    }
    const retry: Retry | undefined =
      wakeScheduled || (!saving && games[0]?.result)
        ? undefined
        : {
            kind: "model",
            run: () => void this.#session.dispatch("resume", this.#current().id),
          };
    this.#publish({ phase: "idle", retry, wakeScheduled: false, error: null });
  }

  retry() {
    this.#snapshot.retry?.run();
  }

  async #submit(game: Game, trigger?: TurnTrigger) {
    this.#session.cancel();
    const phase = trigger && !game.result ? "thinking" : "idle";
    const scope = this.#scope;
    try {
      await this.#save(game, phase);
      if (scope !== this.#scope || !trigger || game.result || this.#snapshot.retry) {
        return;
      }
      // 写入期间切换连接会暂停本轮，已经提交的玩家输入仍归当前对局。
      if (this.#snapshot.models.selected) {
        void this.#session.dispatch(trigger, game.id);
      } else {
        this.stop();
      }
    } catch (error) {
      if (scope === this.#scope) {
        this.#failed(error, { kind: "save", run: () => void this.#submit(game, trigger) });
      }
    }
  }

  async #save(game: Game, phase = this.#snapshot.phase) {
    const scope = this.#scope;
    if (!scope || this.#saving) {
      throw new Error("无法在当前范围保存对局");
    }
    if (game.result) {
      game.finishedAt ??= Date.now();
    }
    const games = [game, ...this.#snapshot.games.filter((g) => g.id !== game.id)];
    this.#publish({ phase, saving: true, retry: undefined, error: null, wakeScheduled: false });
    const task = this.#deps.storage.write(scope.chatId, scope.space, { version: 1, games });
    this.#saving = task;
    try {
      await task;
      if (scope === this.#scope) {
        if (game.result) {
          this.#history.reset();
        }
        this.#publish({ games });
      }
    } finally {
      this.#saving = undefined;
      if (scope === this.#scope) {
        this.#publish({ saving: false });
      }
    }
  }

  async #decide(trigger: TurnTrigger, signal: AbortSignal) {
    const game = this.#current();
    if (!this.#scope) {
      throw new Error("请先选择聊天");
    }
    const selected = this.#snapshot.models.selected;
    if (!selected) {
      throw new Error("请先在读心术选择 API");
    }
    const partner = this.#snapshot.people.find((p) => p.id === game.partner.id);
    const player = this.#snapshot.people.find((p) => p.id === game.player.id);
    if (!partner || !player) {
      throw new Error("参与人物已不在当前资料中，可以认输后重新选择人物");
    }
    return decideMove(this.#deps, { ...game, partner, player }, trigger, {
      signal,
      scope: this.#scope.query,
      connectionId: selected.id,
      history: this.#history,
      activity: this.activity,
    });
  }

  #failed(error: unknown, retry?: Retry) {
    const message = error instanceof Error ? error.message : String(error);
    this.#publish({
      retry,
      saving: false,
      phase: "idle",
      wakeScheduled: false,
      error: message,
    });
  }
}

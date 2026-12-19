import type { DataScope } from "../data-source/public.ts";
import { gameModels, type GameEntry, type ModelSource } from "../game-center/public.ts";
import type { SavedGame } from "./game-save.ts";
import {
  conversationBinding,
  readGameData,
  readerSource,
  watchReaderModels,
  type GameDependencies,
} from "./game-data.ts";
import {
  newGame,
  type Game,
  type GamePerson,
  type Setup,
  type PlayerEvent,
} from "./game-records.ts";
import { play, type Move } from "./mind-reader.ts";
import { ReaderConversation, playerMessage, readerInputText } from "./mind-reader-agent.ts";

interface Snapshot {
  models: ReturnType<typeof gameModels>;
  people: GamePerson[];
  scope?: DataScope;
  game?: Game;
  phase: "loading" | "idle" | "thinking" | "paused" | "failed";
  error?: string;
  rosterError?: string;
  storageError?: string;
  launchKey: number;
}

/** 一个聊天的每个资料空间只保留一局。退出或更换资料实例时释放运行中的 Agent，保留本地存档。 */
export class MindReaderService implements GameEntry {
  readonly id: ModelSource["appId"];
  readonly preferences: GameDependencies["modelPreference"];
  readonly #deps: GameDependencies;
  readonly #listeners = new Set<() => void>();
  #snapshot: Snapshot;
  #opened = false;
  #source?: ReturnType<typeof readerSource>;
  #storageKey?: string;
  #conversation?: ReaderConversation;
  #run?: AbortController;

  constructor(deps: GameDependencies) {
    this.#deps = deps;
    this.id = deps.appId;
    this.preferences = deps.modelPreference;
    this.#snapshot = {
      people: [],
      models: gameModels(deps),
      phase: "loading",
      launchKey: 0,
    };
    deps.chat.subscribe(() => this.#checkSource());
    deps.data.subscribe(() => this.#checkSource());
    watchReaderModels(deps, (models, changed) => {
      if (changed) {
        this.stop();
        this.#discardConversation();
        if (this.#snapshot.game) {
          void this.save();
        }
      }
      this.#publish({ models });
    });
  }

  getSnapshot = () => this.#snapshot;
  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
  readonly activity = {
    inputText: readerInputText,
    getSnapshot: () => this.#conversation?.agent,
    subscribe: this.subscribe,
  };

  #publish(fields: Partial<Snapshot>) {
    this.#snapshot = { ...this.#snapshot, ...fields };
    for (const listener of this.#listeners) {
      listener();
    }
  }

  launch() {
    this.#publish({ launchKey: this.#snapshot.launchKey + 1 });
  }
  open() {
    this.#opened = true;
    this.#checkSource();
  }
  quit() {
    this.#opened = false;
    this.#reset();
  }
  #reset() {
    this.#discardConversation();
    this.#source = undefined;
    this.#storageKey = undefined;
    this.#publish({
      launchKey: this.#snapshot.launchKey + 1,
      people: [],
      game: undefined,
      scope: undefined,
      phase: "loading",
      error: undefined,
      rosterError: undefined,
      storageError: undefined,
    });
  }
  #discardConversation() {
    this.#run?.abort();
    this.#run = undefined;
    this.#conversation?.dispose();
    this.#conversation = undefined;
  }

  #checkSource() {
    if (!this.#opened) {
      return;
    }
    const source = readerSource(this.#deps);
    if (source.chat !== this.#source?.chat || source.binding !== this.#source.binding) {
      this.#reset();
      this.#publish(
        source.scope ? { scope: source.scope } : { phase: "idle", rosterError: source.error },
      );
    } else if (source.version === this.#source.version) {
      return;
    }
    this.#source = source;
    void this.reload();
  }

  async reload() {
    const scope = this.#snapshot.scope;
    if (!scope) {
      return;
    }
    const source = this.#source;
    try {
      const { people, key, saved } = await readGameData(this.#deps, scope, this.#storageKey);
      // 资料变化或切换聊天后，迟到的名单和存档都不能覆盖新局。
      if (source !== this.#source) {
        return;
      }
      if (key === this.#storageKey) {
        this.#publish({ people, rosterError: undefined });
        return;
      }
      this.#restore(key, people, saved);
    } catch (error) {
      if (source === this.#source) {
        this.#publish({
          rosterError: error instanceof Error ? error.message : String(error),
          phase: this.#snapshot.game ? this.#snapshot.phase : "idle",
        });
      }
    }
  }

  #restore(key: string, people: GamePerson[], saved?: SavedGame) {
    const { selected } = this.#snapshot.models;
    const history = saved?.conversation;
    const conversation =
      saved && selected && history?.binding === conversationBinding(this.#deps, selected)
        ? new ReaderConversation(
            this.#deps,
            selected,
            saved.game,
            this.#snapshot.scope!,
            this.#move,
            this.save,
            history,
          )
        : undefined;
    this.#discardConversation();
    const switched = this.#storageKey !== undefined;
    this.#storageKey = key;
    this.#conversation = conversation;
    this.#publish({
      people,
      launchKey: this.#snapshot.launchKey + (switched ? 1 : 0),
      rosterError: undefined,
      error: undefined,
      storageError: undefined,
      game: saved?.game,
      phase: (conversation?.needsReply ?? saved?.paused) ? "paused" : "idle",
    });
    if (history && !conversation) {
      void this.save();
    }
  }

  save = async () => {
    const key = this.#storageKey;
    if (!key) {
      return;
    }
    const { game, phase, scope } = this.#snapshot;
    let storageError: string | undefined;
    try {
      const conversation = this.#conversation?.snapshot();
      const paused = this.#conversation?.needsReply ?? phase !== "idle";
      await this.#deps.storage.save(key, game ? { game, paused, conversation } : undefined);
    } catch (error) {
      storageError = (game ? "保存本局失败：" : "清除存档失败：") + (error as Error).message;
    }
    if (
      scope === this.#snapshot.scope &&
      key === this.#storageKey &&
      storageError !== this.#snapshot.storageError
    ) {
      this.#publish({ storageError });
    }
  };

  clearGame() {
    this.#discardConversation();
    this.#publish({
      game: undefined,
      phase: "idle",
      error: undefined,
      launchKey: this.#snapshot.launchKey + 1,
    });
    void this.save();
  }

  selectModel(id: string | null) {
    this.preferences.setOverride(this.id, id);
  }

  start(setup: Setup) {
    const { models, people, game } = this.#snapshot;
    if (!models.selected) {
      throw new Error("请先在读心术选择 API");
    }
    if (game && !game.result) {
      throw new Error("请先完成当前对局");
    }
    const next = newGame(people, setup);

    this.#discardConversation();
    void this.#respond(next);
  }

  send(input: PlayerEvent) {
    const game = play(this.#snapshot.game!, input);
    if (input.type === "playerResign" && !this.#snapshot.models.selected) {
      this.#publish({ game, phase: "idle", error: undefined });
      void this.save();
      return;
    }
    // 新对话会从更新后的公开记录开始。已有对话只需这一条新输入。
    this.#conversation?.agent.steer(playerMessage(game.events.at(-1)!));
    if (input.type !== "chat" || this.preferences.mindReaderChatMode() === "interrupt") {
      this.#run?.abort();
    }
    void this.#respond(game);
  }

  stop() {
    if (this.#snapshot.phase !== "thinking") {
      return;
    }
    this.#run?.abort();
    this.#publish({ phase: "paused" });
  }

  retry() {
    const { game, phase } = this.#snapshot;
    if (game && (phase === "paused" || phase === "failed")) {
      void this.#respond(game);
    }
  }

  async #respond(game: Game) {
    const thinking = { game, phase: "thinking", error: undefined } as const;
    // 插话、暂停后立即继续都由正在运行的调用收尾，不能并发启动同一个 Agent。
    if (this.#run) {
      this.#publish(thinking);
      void this.save();
      return;
    }
    const { models, scope, people } = this.#snapshot;
    const player = people.find((p) => p.id === game.player.id);
    const partner = people.find((p) => p.id === game.partner.id);
    if (!models.selected || !player || !partner) {
      const error = models.selected ? "参与人物已不在当前资料中" : "请先在读心术选择 API";
      this.#publish({ game, phase: "failed", error });
      void this.save();
      return;
    }

    const run = new AbortController();
    this.#run = run;
    try {
      this.#conversation ??= new ReaderConversation(
        this.#deps,
        models.selected,
        { ...game, player, partner },
        scope!,
        this.#move,
        this.save,
      );
      this.#publish(thinking);
      void this.save();
      await this.#conversation.reply(run.signal);
    } catch (error) {
      if (!run.signal.aborted) {
        this.#run = undefined;
        // 构造工具时也可能失败。运行途中失败则保留已经生效的动作。
        this.#publish({
          game: this.#conversation ? this.#snapshot.game : game,
          phase: "failed",
          error: error instanceof Error ? error.message : String(error),
        });
        void this.save();
        return;
      }
    }

    // 切换对局或模型时旧运行可能晚于新运行退出。
    if (this.#run !== run) {
      return;
    }
    this.#run = undefined;
    if (this.#snapshot.phase !== "thinking") {
      return;
    }
    if (this.#conversation!.needsReply) {
      void this.#respond(this.#snapshot.game!);
      return;
    }
    this.#publish({ phase: "idle" });
  }

  #move = (move: Move) => {
    const game = play(this.#snapshot.game!, move);
    this.#publish({ game });
    return game;
  };
}

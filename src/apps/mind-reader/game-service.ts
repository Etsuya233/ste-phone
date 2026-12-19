import type { AiTransport } from "../../core/ai/public.ts";
import type { ChatContext, PhoneChat } from "../../core/chat/public.ts";
import type { DataAppPublic, DataScope } from "../data-source/public.ts";
import { gameModels, type GameEntry, type ModelSource } from "../game-center/public.ts";
import { watchReaderModels } from "./game-data.ts";
import {
  newGame,
  type ChatMode,
  type Game,
  type GamePerson,
  type Setup,
  type PlayerEvent,
} from "./game-records.ts";
import { play, type Move } from "./mind-reader.ts";
import { ReaderConversation, playerMessage, readerInputText } from "./mind-reader-agent.ts";

interface GameDependencies extends ModelSource {
  transport: AiTransport;
  data: DataAppPublic;
  chat: ChatContext;
}
interface Snapshot {
  models: ReturnType<typeof gameModels>;
  people: GamePerson[];
  scope?: DataScope;
  game?: Game;
  chatMode: ChatMode;
  phase: "loading" | "idle" | "thinking" | "paused" | "failed";
  error?: string;
  rosterError?: string;
  launchKey: number;
}

/** 一个 Phone 只保留一局。离开页面不影响会话，退出应用或更换资料实例时释放。 */
export class MindReaderService implements GameEntry {
  readonly id: ModelSource["appId"];
  readonly preferences: GameDependencies["modelPreference"];
  readonly #deps: GameDependencies;
  readonly #listeners = new Set<() => void>();
  #snapshot: Snapshot;
  #opened = false;
  #source?: { chat: PhoneChat | null; key: string };
  #version = "";
  #conversation?: ReaderConversation;
  #run?: AbortController;

  constructor(deps: GameDependencies) {
    this.#deps = deps;
    this.id = deps.appId;
    this.preferences = deps.modelPreference;
    this.#snapshot = {
      people: [],
      chatMode: "interrupt",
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
    this.#publish({
      launchKey: this.#snapshot.launchKey + 1,
      people: [],
      game: undefined,
      scope: undefined,
      phase: "loading",
      error: undefined,
      rosterError: undefined,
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
    const { chat, data } = this.#deps;
    const current = chat.getSnapshot();
    const { context, revision, characterRevision, sourceId } = data.getSnapshot();
    const { chatIdentity, scopeId, available } = context;
    const key = JSON.stringify([chatIdentity, scopeId, available, sourceId]);
    const version = JSON.stringify([revision, characterRevision]);
    // ST 同名重载也会提供新的聊天快照，旧会话和未完成输入随旧快照释放。
    if (current !== this.#source?.chat || key !== this.#source.key) {
      this.#reset();
      this.#source = { chat: current, key };
      if (!current || !chatIdentity || !scopeId || !available) {
        this.#publish({
          phase: "idle",
          rosterError: context.message || "请打开有 Memory 人物资料的聊天",
        });
        return;
      }
      this.#publish({ scope: { chatIdentity, scopeId } });
    } else if (this.#version === version) {
      return;
    }
    this.#version = version;
    void this.reload();
  }

  async reload() {
    const scope = this.#snapshot.scope;
    if (!scope) {
      return;
    }
    const version = this.#version;
    let people = this.#snapshot.people;
    let rosterError: string | undefined;
    try {
      const profiles = await this.#deps.data.readCharacters(scope);
      people = profiles.map(({ id, name, avatar }) => ({ id, name, avatar }));
    } catch (error) {
      rosterError = error instanceof Error ? error.message : String(error);
    }
    // 同一实例只更新名单，旧版本和旧聊天的异步结果都不能覆盖当前名单。
    if (this.#snapshot.scope !== scope || version !== this.#version) {
      return;
    }
    this.#publish({
      people,
      rosterError,
      phase: this.#snapshot.game ? this.#snapshot.phase : "idle",
    });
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

  setChatMode(chatMode: ChatMode) {
    this.#publish({ chatMode });
  }

  send(input: PlayerEvent) {
    const game = play(this.#snapshot.game!, input);
    if (input.type === "playerResign" && !this.#snapshot.models.selected) {
      this.#publish({ game, phase: "idle", error: undefined });
      return;
    }
    // 新对话会从更新后的公开记录开始。已有对话只需这一条新输入。
    this.#conversation?.agent.steer(playerMessage(game.events.at(-1)!));
    if (input.type !== "chat" || this.#snapshot.chatMode === "interrupt") {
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
      return;
    }
    const { models, scope, people } = this.#snapshot;
    const player = people.find((p) => p.id === game.player.id);
    const partner = people.find((p) => p.id === game.partner.id);
    if (!models.selected || !player || !partner) {
      const error = models.selected ? "参与人物已不在当前资料中" : "请先在读心术选择 API";
      this.#publish({ game, phase: "failed", error });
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
      );
      this.#publish(thinking);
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

import type { Agent } from "@earendil-works/pi-agent-core";
import { AgentActivity, requestError } from "../../core/ai/agent-activity.ts";
import { runAgent } from "../../core/ai/agent-run.ts";
import { delay } from "../../core/ai/delay.ts";
import type { AiTransport } from "../../core/ai/public.ts";
import type { ChatContext, PhoneChat } from "../../core/chat/public.ts";
import type { DataAppPublic, DataScope } from "../data-source/public.ts";
import { gameModels, type GameEntry, type ModelSource } from "../game-center/public.ts";
import { watchReaderModels } from "./game-data.ts";
import {
  newGame,
  triggerLabels,
  type Game,
  type GamePerson,
  type Setup,
  type PlayerEvent,
  type GameEvent,
  type TurnTrigger,
} from "./game-records.ts";
import { moveLabels, play, type Move } from "./mind-reader.ts";
import { createGameAgent, finalSpeech, gamePrompt } from "./mind-reader-agent.ts";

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
  phase: "loading" | "idle" | "thinking" | "paused" | "failed";
  error?: string;
  rosterError?: string;
  launchKey: number;
}

/** 一个 Phone 只保留一局。离开页面不影响会话，退出应用或更换资料实例时释放。 */
export class MindReaderService implements GameEntry {
  readonly id: ModelSource["appId"];
  readonly activity = new AgentActivity();
  readonly preferences: GameDependencies["modelPreference"];
  readonly #deps: GameDependencies;
  readonly #listeners = new Set<() => void>();
  #snapshot: Snapshot;
  #opened = false;
  #source?: { chat: PhoneChat | null; key: string };
  #version = "";
  #conversation?: { agent: Agent; lifetime: AbortController };
  // 仅合并尚未交给 Pi 的输入。认输会改变胜负，即使没有新聊天也要发送当前局面。
  #unsent?: GameEvent[];
  #run?: AbortController;
  #task = Promise.resolve();

  constructor(deps: GameDependencies) {
    this.#deps = deps;
    this.id = deps.appId;
    this.preferences = deps.modelPreference;
    this.#snapshot = { people: [], models: gameModels(deps), phase: "loading", launchKey: 0 };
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
    this.#run?.abort();
    this.#discardConversation();
    this.#source = undefined;
    this.activity.clear();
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
    this.#conversation?.lifetime.abort();
    this.#conversation = undefined;
    this.#unsent = undefined;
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
    this.#run?.abort();
    this.#discardConversation();
    this.activity.clear();
    this.#dispatch(next, "start");
  }

  send(input: PlayerEvent) {
    const game = play(this.#snapshot.game!, input);
    this.#unsent ??= [];
    this.#unsent.push(game.events.at(-1)!);
    this.#dispatch(game, input.type);
  }

  resign() {
    const game = play(this.#snapshot.game!, { type: "playerResign" });
    if (this.#snapshot.models.selected) {
      this.#unsent ??= [];
      this.#dispatch(game, "resign");
    } else {
      this.#publish({ game, phase: "idle", error: undefined });
    }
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
      this.#dispatch(game, "resume");
    }
  }

  #dispatch(game: Game, trigger: TurnTrigger) {
    this.#run?.abort();
    this.#run = new AbortController();
    const { signal } = this.#run;
    // 插话立即打断生成或等待。等旧运行撤回未完成回复、解除订阅后，才能复用 Agent。
    this.#task = this.#task.then(() => this.#reply(game, trigger, signal));
    this.#publish({ game, phase: "thinking", error: undefined });
  }

  async #reply(game: Game, trigger: TurnTrigger, signal: AbortSignal) {
    try {
      if (trigger === "chat") {
        await delay(0.35, signal);
      }
      signal.throwIfAborted();
      this.activity.start(triggerLabels[trigger], signal);
      const { agent, connection, player, partner } = this.#connect(game);
      const requests = { ...this.preferences.getAgentOptions(), connection };
      const prompt = gamePrompt(agent, { ...game, player, partner }, trigger, this.#unsent);
      this.#unsent = undefined;
      const { reply } = await runAgent(agent, prompt, {
        signal,
        activity: this.activity,
        requests,
      });
      signal.throwIfAborted();
      if (reply && reply.stopReason !== "stop" && reply.stopReason !== "toolUse") {
        throw new Error(requestError(reply, connection), { cause: reply.diagnostics });
      }
      const text = finalSpeech(reply);
      if (text) {
        this.#move({ type: "say", text });
      }
      this.activity.finish("completed");
      this.#publish({ phase: "idle" });
    } catch (error) {
      if (signal.aborted) {
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      this.activity.finish("failed", message);
      this.#publish({ phase: "failed", error: message });
    }
  }

  #connect(game: Game) {
    const { models, people } = this.#snapshot;
    if (!models.selected) {
      throw new Error("请先在读心术选择 API");
    }
    const player = people.find((p) => p.id === game.player.id);
    const partner = people.find((p) => p.id === game.partner.id);
    if (!player || !partner) {
      throw new Error("参与人物已不在当前资料中");
    }
    const connection = this.#deps.connections.getConnection(models.selected.id);
    const send = this.#deps.transport.createStream(connection, {
      app: "games",
      operation: "读心术",
      toolChoice: "auto",
    });
    // 每轮固定连接凭据，剧情查询和工具则跟随整个会话。
    if (this.#conversation) {
      this.#conversation.agent.streamFunction = send;
    } else {
      const lifetime = new AbortController();
      const story = this.preferences.mindReaderStoryTools()
        ? {
            data: this.#deps.data,
            scope: this.#snapshot.scope!,
            actorId: partner.id,
            participantIds: [partner.id, player.id],
            signal: lifetime.signal,
          }
        : undefined;
      const agent = createGameAgent(connection.model, send, this.#move, story);
      this.#conversation = { agent, lifetime };
    }
    return { agent: this.#conversation.agent, connection, player, partner };
  }

  #move = (move: Move) => {
    const game = play(this.#snapshot.game!, move);
    this.activity.event(moveLabels[move.type], move.type === "resign" ? undefined : move.text);
    this.#publish({ game });
    return game;
  };
}

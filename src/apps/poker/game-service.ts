import type { AgentActivity } from "../../core/ai/agent-activity.ts";
import type { CharacterProfile } from "../data-source/public.ts";
import { gameModels } from "../game-center/public.ts";
import { input, inputText } from "./agent/protocol.ts";
import { SeatSession } from "./agent/seat.ts";
import type { Action, PokerGame, PokerSnapshot, Setup, TableEvent } from "./domain.ts";
import {
  participants,
  publicPerson,
  tableSource,
  watchModels,
  type PokerDependencies,
} from "./game-data.ts";
import { IdleWakeup } from "./idle.ts";
import { applyAction, deal } from "./rules/index.ts";

function active(game?: PokerGame) {
  return game?.mode === "running" || game?.mode === "step";
}

/** 每部 Phone 只保留当前一桌。所有用户按钮和模型工具都在此同步提交。 */
export class PokerService {
  readonly id = "poker";
  readonly preferences: PokerDependencies["modelPreference"];
  readonly #deps: PokerDependencies;
  readonly #listeners = new Set<() => void>();
  readonly #activities = new Map<number, AgentActivity>();
  #snapshot: PokerSnapshot;
  #source?: ReturnType<typeof tableSource>;
  #profiles: readonly CharacterProfile[] = [];
  #sessions: (SeatSession | null)[] = [];
  readonly #idle = new IdleWakeup();
  #tableVisible = false;
  #sequence = 0;
  #opened = false;

  constructor(deps: PokerDependencies) {
    this.#deps = deps;
    this.preferences = deps.modelPreference;
    this.#snapshot = {
      models: gameModels(deps),
      people: [],
      loading: true,
      seats: [],
      launchKey: 0,
    };
    deps.chat.subscribe(() => this.#checkSource());
    deps.data.subscribe(() => this.#checkSource());
    watchModels(deps, (models, changed) => {
      const { game } = this.#snapshot;
      if (changed && game && game.mode !== "finished") {
        this.#snapshot = { ...this.#snapshot, models, game: { ...game, mode: "paused" } };
        this.#sessions.forEach((s) => s?.cancel(true));
        this.#publish({});
      } else {
        this.#publish({ models });
      }
    });
  }

  getSnapshot = () => this.#snapshot;
  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  activityFor(seat: number): AgentActivity {
    let activity = this.#activities.get(seat);
    if (!activity) {
      activity = {
        inputText,
        getSnapshot: () => this.#sessions[seat]?.agent,
        subscribe: this.subscribe,
      };
      this.#activities.set(seat, activity);
    }
    return activity;
  }

  #publish(fields: Partial<PokerSnapshot>) {
    const next = { ...this.#snapshot, ...fields };
    next.seats = this.#sessions.map((s) => s?.status(active(next.game)) ?? null);
    this.#snapshot = next;
    this.#idle.sync(next, this.#tableVisible, this.#wakeIdle);
    this.#listeners.forEach((listener) => listener());
  }

  setTableVisible(visible: boolean) {
    this.#tableVisible = visible;
    this.#idle.sync(this.#snapshot, visible, this.#wakeIdle);
  }

  #wakeIdle = (seat: number) => {
    this.#sessions[seat]!.agent.steer(input({ type: "idle" }));
    this.#advance(this.#snapshot.game!);
  };

  open() {
    this.#opened = true;
    this.#checkSource();
  }

  launch() {
    this.#publish({ launchKey: this.#snapshot.launchKey + 1 });
  }

  quit() {
    this.#opened = false;
    this.#source = undefined;
    this.#release();
  }

  #release() {
    const sessions = this.#sessions;
    this.#sessions = [];
    this.#profiles = [];
    this.#publish({
      game: undefined,
      people: [],
      scopeKey: undefined,
      loading: true,
      error: undefined,
      launchKey: this.#snapshot.launchKey + 1,
    });
    sessions.forEach((s) => s?.cancel());
  }

  #checkSource() {
    if (!this.#opened) {
      return;
    }
    const next = tableSource(this.#deps);
    const prior = this.#source;
    const same = prior && next.chat === prior.chat && next.binding === prior.binding;
    if (same && next.version === prior.version) {
      return;
    }
    this.#source = next;
    if (!same) {
      this.#release();
    }
    void this.reload();
  }

  async reload() {
    const source = this.#source;
    if (!source) {
      return;
    }
    if (!source.scope) {
      this.#publish({ loading: false, scopeKey: undefined, error: source.error });
      return;
    }
    const scopeKey = `${source.scope.chatIdentity}::${source.scope.scopeId}`;
    this.#publish({ loading: true, scopeKey, error: undefined });
    try {
      const profiles = await this.#deps.data.readCharacters(source.scope);
      // 重载同名聊天、切换资料实例及更新名单都能使之前的异步读取过期。
      if (this.#source === source) {
        this.#profiles = profiles;
        this.#publish({ people: profiles.map(publicPerson), scopeKey, loading: false });
      }
    } catch (error) {
      if (this.#source === source) {
        this.#publish({
          loading: false,
          scopeKey,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  selectModel(id: string | null) {
    this.preferences.setOverride(this.id, id);
  }

  start(setup: Setup) {
    // 大厅已确认换桌。新桌就绪前保留旧局，避免配置错误中断正在进行的牌局。
    const { models, loading, error } = this.#snapshot;
    if (!models.selected) {
      throw new Error("请先为扑克选择 API");
    }
    if (loading || error) {
      throw new Error(error ?? "正在读取人物资料");
    }
    const people = participants(setup, this.#profiles);
    const game: PokerGame = {
      id: String(++this.#sequence),
      players: people.map(publicPerson),
      human: setup.human,
      table: deal(people.length, setup.rules),
      mode: "running",
    };
    const sessions = people.map(({ profileText }, seat) => {
      if (seat === game.human) {
        return null;
      }
      return new SeatSession(
        {
          ...this.#deps,
          game: () => this.#snapshot.game!,
          submit: (action, turnId) => this.#commit(game.id, seat, turnId, action),
          changed: (session) => this.#seatChanged(seat, session),
        },
        seat,
        profileText,
        game,
        models.selected!,
      );
    });
    this.#sessions.forEach((s) => s?.cancel());
    this.#sessions = sessions;
    this.#advance(game);
  }

  send(action: Action, turnId: number, gameId: string) {
    const seat = this.#snapshot.game?.human;
    if (seat == null) {
      throw new Error("旁观时不能代打或发言");
    }
    this.#commit(gameId, seat, turnId, action);
  }

  #commit(gameId: string, seat: number, turnId: number, action: Action) {
    const { game } = this.#snapshot;
    if (!game || game.id !== gameId || !active(game) || this.#sessions[seat]?.blocked) {
      throw new Error("本局已暂停、结束或座位已停止");
    }
    const table = applyAction(game.table, seat, turnId, action);
    const event = table.events.at(-1)!;
    let mode = game.mode;
    if (table.winner !== null) {
      mode = "finished";
    } else if (mode === "step" && event.type !== "say") {
      mode = "paused";
    }
    this.#advance({ ...game, table, mode }, event);
    return event;
  }

  #seatChanged(seat: number, session: SeatSession) {
    // 旧桌的取消、网络返回和订阅回调都不能改变新桌。
    if (session !== this.#sessions[seat]) {
      return;
    }
    const game = this.#snapshot.game!;
    if (game.mode === "step" && game.table.turn === seat && session.blocked) {
      this.pause();
      return;
    }
    this.#advance(game);
  }

  #advance(game: PokerGame, event?: TableEvent) {
    // 逐手或结算先冻结提交权限，再取消生成。给所有接收席投递后才能通知 UI 和唤醒空闲席。
    this.#snapshot = { ...this.#snapshot, game };
    const running = active(game);
    this.#sessions.forEach((session, seat) => {
      if (!session) {
        return;
      }
      if (running) {
        session.sync(game, this.#snapshot.models.selected!);
      } else {
        session.cancel();
      }
      if (event && seat !== event.seat) {
        session.agent.steer(input(event));
      }
    });
    this.#publish({});
    for (const session of this.#sessions) {
      // 订阅者可以在通知中停止、离桌或发出下一条消息。
      if (!running || this.#snapshot.game !== game) {
        break;
      }
      session?.wake();
    }
  }

  pause() {
    const { game } = this.#snapshot;
    if (game && active(game)) {
      this.#advance({ ...game, mode: "paused" });
    }
  }

  resume() {
    const { game, models } = this.#snapshot;
    if (game?.mode !== "paused") {
      return;
    }
    if (!models.selected) {
      throw new Error("请先为扑克选择 API");
    }
    this.#advance({ ...game, mode: "running" });
  }

  step() {
    const { game, models } = this.#snapshot;
    if (game?.mode !== "paused" || game.human !== null) {
      return;
    }
    if (!models.selected) {
      throw new Error("请先为扑克选择 API");
    }
    if (this.#sessions[game.table.turn!]!.blocked) {
      throw new Error("请先继续当前出牌人的会话");
    }
    this.#advance({ ...game, mode: "step" });
  }

  stopSeat(seat: number) {
    const session = this.#sessions[seat];
    if (session && this.#snapshot.game?.mode !== "finished") {
      session.stop();
      this.#seatChanged(seat, session);
    }
  }

  retrySeat(seat: number) {
    const session = this.#sessions[seat];
    if (session && this.#snapshot.game?.mode !== "finished") {
      session.retry();
      this.#seatChanged(seat, session);
    }
  }
}

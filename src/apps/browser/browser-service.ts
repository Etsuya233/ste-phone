import { uuidv7 } from "@earendil-works/pi-ai";
import type { BrowserConversations } from "./browser-conversations.ts";
import type { AiTransport } from "../../core/ai/public.ts";
import type { ChatContext } from "../../core/chat/public.ts";
import type { DataAppPublic } from "../data-source/public.ts";
import type { ModelConnectionsReader } from "../settings/public.ts";
import { readBrowserAuthors, sameWebsiteAuthor } from "./browser-authors.ts";
import { generateWebsite, type BrowserStep } from "./browser-generation.ts";
import { emptyBrowserData, newWebsite } from "./browser.ts";
import type {
  BrowserData,
  BrowserStorage,
  WebsiteAuthor,
  WebsiteVersion,
  WebsiteWork,
} from "./browser.ts";

export interface BrowserActivity {
  readonly runId: number;
  readonly turnIndex: number;
  readonly instruction: string;
  readonly steps: readonly BrowserStep[];
  readonly status: "running" | "done" | "failed" | "stopped";
}

interface Workspace {
  // 同一作品可清空对话重新创作，标识随本机对话保存，独立于作品版本和单次运行。
  readonly sessionIds: ReadonlyMap<string, string>;
  readonly recovery: ReadonlyMap<string, WebsiteWork | null>;
  readonly activities: ReadonlyMap<string, BrowserActivity>;
  readonly saved: BrowserData;
  readonly readError: string | null;
  readonly drafts: ReadonlyMap<string, WebsiteWork>;
  readonly instructions: ReadonlyMap<string, string>;
  readonly saving: string | null;
  readonly error: string | null;
}

interface Generation {
  readonly sessionId: string;
  readonly chatId: string;
  readonly workId: string;
  readonly controller: AbortController;
}

export interface BrowserSnapshot extends Workspace {
  readonly chatId: string | null;
  readonly generation: Generation | null;
  readonly authorRevision: number;
}

const emptyWorkspace: Workspace = {
  sessionIds: new Map(),
  recovery: new Map(),
  saved: emptyBrowserData,
  readError: null,
  drafts: new Map(),
  instructions: new Map(),
  activities: new Map(),
  saving: null,
  error: null,
};

interface BrowserDependencies {
  readonly chat: ChatContext;
  readonly storage: BrowserStorage;
  readonly conversations: BrowserConversations;
  readonly data: DataAppPublic;
  readonly connections: ModelConnectionsReader;
  readonly transport: AiTransport;
}

export class BrowserService {
  readonly #workspaces = new Map<string, Workspace>();
  readonly #listeners = new Set<() => void>();
  #snapshot: BrowserSnapshot = {
    ...emptyWorkspace,
    chatId: null,
    generation: null,
    authorRevision: 0,
  };
  #generation: Generation | null = null;
  #nextRunId = 0;
  #sourceInstance: string | null = null;
  #authorRevision = 0;
  #characterRevision: number | undefined;

  readonly #dependencies: BrowserDependencies;

  constructor(dependencies: BrowserDependencies) {
    this.#dependencies = dependencies;
    dependencies.chat.subscribe(this.#chatChanged);
    dependencies.data.subscribe(this.#sourceChanged);
    this.#sourceChanged();
    this.#chatChanged();
  }

  getSnapshot = (): BrowserSnapshot => this.#snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  readAuthors = () => readBrowserAuthors(this.#dependencies.data);

  open = (): void => {
    const { chatId } = this.#snapshot;
    if (!chatId || this.#workspaces.has(chatId)) {
      return;
    }
    this.#loadWorkspace(chatId, emptyWorkspace);
  };

  #loadWorkspace(chatId: string, previous: Workspace): void {
    // 重新打开同一聊天时保留草稿和本机过程，已提交的作品重新从聊天文件读取。
    try {
      const saved = this.#dependencies.storage.read(chatId) ?? emptyBrowserData;
      const restored = this.#dependencies.conversations.restore(chatId, saved);
      this.#workspaces.set(chatId, {
        ...previous,
        readError: null,
        ...restored,
        activities: new Map([...restored.activities, ...previous.activities]),
        sessionIds: new Map([...restored.sessionIds, ...previous.sessionIds]),
      });
    } catch (cause) {
      this.#workspaces.set(chatId, {
        ...previous,
        saved: emptyBrowserData,
        readError: (cause as Error).message,
      });
    }
    this.#publish(chatId);
  }

  create(author: WebsiteAuthor, authorRevision: number): string {
    const chatId = this.#activeChat();
    if (this.#snapshot.saving) {
      throw new Error("请等待当前保存完成");
    }
    if (authorRevision !== this.#authorRevision) {
      throw new Error("人物资料已更新，请重新选择作者");
    }
    const work = newWebsite(author);
    this.#editDraft(chatId, work);
    return work.id;
  }

  edit(workId: string, changes: Partial<Pick<WebsiteWork, "title" | "source">>): void {
    const chatId = this.#activeChat();
    this.#editDraft(chatId, { ...this.#editableWork(workId), ...changes });
  }

  discard(workId: string): void {
    const chatId = this.#activeChat();
    const work = this.#editableWork(workId);
    const sessionIds = new Map(this.#snapshot.sessionIds);
    if (!this.#snapshot.saved.works.some((item) => item.id === workId)) {
      sessionIds.delete(workId);
      this.#dependencies.conversations.discard(chatId, workId);
    } else if (this.#snapshot.activities.has(workId)) {
      this.#dependencies.conversations.write(chatId, workId, {
        sessionId: sessionIds.get(workId),
        turns: work.turns,
      });
    }
    const saved = {
      ...this.#snapshot.saved,
      works: this.#snapshot.saved.works.map((item) =>
        item.id === workId ? { ...item, turns: work.turns } : item,
      ),
    };
    const drafts = new Map(this.#snapshot.drafts);
    const instructions = new Map(this.#snapshot.instructions);
    const activities = new Map(this.#snapshot.activities);
    drafts.delete(workId);
    instructions.delete(workId);
    activities.delete(workId);
    this.#update(chatId, { saved, drafts, instructions, activities, sessionIds, error: null });
  }

  clearConversation(workId: string): void {
    const chatId = this.#activeChat();
    const work = this.#editableWork(workId);
    this.#dependencies.conversations.write(chatId, workId, { turns: [] });
    const sessionIds = new Map(this.#snapshot.sessionIds);
    sessionIds.delete(workId);
    const drafts = new Map(this.#snapshot.drafts);
    if (drafts.has(workId)) {
      drafts.set(workId, { ...work, turns: [] });
    }
    const saved = {
      ...this.#snapshot.saved,
      works: this.#snapshot.saved.works.map((item) =>
        item.id === workId ? { ...item, turns: [] } : item,
      ),
    };
    const activities = new Map(this.#snapshot.activities);
    activities.delete(workId);
    this.#update(chatId, { saved, drafts, activities, sessionIds, error: null });
  }

  restore(workId: string, version: WebsiteVersion): void {
    const chatId = this.#activeChat();
    const work = this.#editableWork(workId);
    const drafts = new Map(this.#snapshot.drafts);
    // null 表示恢复前没有草稿，撤销时回到已保存状态。
    const recovery = new Map(this.#snapshot.recovery).set(workId, drafts.get(workId) ?? null);
    drafts.set(workId, { ...work, title: version.title, source: version.source });
    this.#update(chatId, { drafts, recovery, error: null });
  }

  undoRestore(workId: string): void {
    const chatId = this.#activeChat();
    this.#editableWork(workId);
    const previous = this.#snapshot.recovery.get(workId);
    if (previous === undefined) {
      return;
    }
    const drafts = new Map(this.#snapshot.drafts);
    if (previous) {
      drafts.set(workId, previous);
    } else {
      drafts.delete(workId);
    }
    this.#update(chatId, { drafts, error: null });
  }

  setInstruction(workId: string, instruction: string): void {
    const chatId = this.#activeChat();
    const instructions = new Map(this.#snapshot.instructions);
    if (instruction) {
      instructions.set(workId, instruction);
    } else {
      instructions.delete(workId);
    }
    this.#update(chatId, { instructions });
  }

  async generate(workId: string, connectionId: string): Promise<boolean> {
    const chatId = this.#activeChat();
    const work = this.#editableWork(workId);
    if (this.#generation) {
      throw new Error("请先停止正在进行的网页创作");
    }
    const instruction = this.#snapshot.instructions.get(workId)?.trim();
    if (!instruction) {
      throw new Error("请输入创作指令");
    }
    const connection = this.#dependencies.connections.getConnection(connectionId);
    const sessionId = this.#snapshot.sessionIds.get(workId) ?? uuidv7();
    const task = { chatId, workId, sessionId, controller: new AbortController() };
    this.#generation = task;
    const sessionIds = new Map(this.#snapshot.sessionIds).set(workId, sessionId);
    const activities = new Map(this.#snapshot.activities);
    activities.set(workId, {
      runId: ++this.#nextRunId,
      turnIndex: work.turns.length,
      instruction,
      steps: [],
      status: "running",
    });
    this.#update(chatId, { activities, sessionIds, error: null });
    try {
      const authors = await this.readAuthors();
      if (this.#generation !== task) {
        return false;
      }
      const author = authors.find((candidate) => sameWebsiteAuthor(candidate, work.author));
      if (!author) {
        throw new Error("当前资料中没有这位作者");
      }
      const result = await generateWebsite({
        sessionId,
        transport: this.#dependencies.transport,
        connection,
        work,
        author,
        instruction,
        signal: task.controller.signal,
        onStep: (step) => this.#recordStep(task, step),
      });
      if (this.#generation !== task) {
        return false;
      }
      const steps = this.#snapshot.activities.get(workId)!.steps;
      const turns = result.turns.map((turn, index) =>
        index === result.turns.length - 1 ? { ...turn, steps } : turn,
      );
      const draft = { ...work, ...result, turns };
      const drafts = new Map(this.#snapshot.drafts).set(workId, draft);
      const instructions = new Map(this.#snapshot.instructions);
      instructions.delete(workId);
      this.#finishActivity(task, draft, "done", { drafts, instructions });
      return true;
    } catch (cause) {
      if (this.#generation === task) {
        this.#finishActivity(task, work, "failed", { error: (cause as Error).message });
      }
      return false;
    } finally {
      if (this.#generation === task) {
        this.#generation = null;
        this.#publish(chatId);
      }
    }
  }

  stop = (): void => {
    const task = this.#generation;
    if (!task) {
      return;
    }
    // 先解除任务归属，忽略停止后仍返回的模型输出。
    this.#generation = null;
    task.controller.abort();
    const work =
      this.#snapshot.drafts.get(task.workId) ??
      this.#snapshot.saved.works.find((item) => item.id === task.workId)!;
    this.#finishActivity(task, work, "stopped");
  };

  #recordStep(task: Generation, step: BrowserStep): void {
    if (this.#generation !== task) {
      return;
    }
    const activity = this.#snapshot.activities.get(task.workId)!;
    const steps = activity.steps.some(({ id }) => id === step.id)
      ? activity.steps.map((item) => (item.id === step.id ? step : item))
      : [...activity.steps, step];
    const activities = new Map(this.#snapshot.activities).set(task.workId, { ...activity, steps });
    this.#update(task.chatId, { activities });
  }

  #finishActivity(
    task: Generation,
    work: WebsiteWork,
    status: Exclude<BrowserActivity["status"], "running">,
    changes: Partial<Workspace> = {},
  ): void {
    const activity = { ...this.#snapshot.activities.get(task.workId)!, status };
    const activities = new Map(this.#snapshot.activities).set(task.workId, activity);
    let error = changes.error ?? null;
    // 流式步骤只更新界面。结束后保存原聊天的一条作品记录，成功轮次与过程一起落盘。
    try {
      this.#dependencies.conversations.write(task.chatId, work.id, {
        sessionId: task.sessionId,
        turns: work.turns,
        activity,
      });
    } catch (cause) {
      const message = `保存创作对话失败：${(cause as Error).message}`;
      error = error ? `${error}\n${message}` : message;
    }
    this.#update(task.chatId, { ...changes, activities, error });
  }

  async save(workId: string): Promise<void> {
    const chatId = this.#activeChat();
    const work = this.#editableWork(workId);
    if (!this.#snapshot.drafts.has(workId)) {
      return;
    }
    const { saved } = this.#snapshot;
    const title = work.title.trim();
    if (!title) {
      throw new Error("请填写作品标题");
    }
    const version = { title, source: work.source, savedAt: new Date().toISOString() };
    const confirmed = { ...work, title, versions: [...work.versions, version] };
    const previous = saved.works.some((item) => item.id === workId);
    const next = {
      ...saved,
      works: previous
        ? saved.works.map((item) => (item.id === workId ? confirmed : item))
        : [confirmed, ...saved.works],
    };
    const target = this.#dependencies.chat.getSnapshot();
    this.#update(chatId, { saving: workId, error: null });
    try {
      // 宿主只保存网页及版本，对话与过程由本机存储拥有。
      await this.#dependencies.storage.write(chatId, {
        ...next,
        works: next.works.map((item) => ({ ...item, turns: [] })),
      });
      // 已重新打开时以新会话读取为准，旧备份的完成不能移除用户草稿。
      if (this.#snapshot.chatId === chatId && this.#dependencies.chat.getSnapshot() !== target) {
        return;
      }
      const drafts = new Map(this.#workspaces.get(chatId)!.drafts);
      drafts.delete(workId);
      this.#update(chatId, { saved: next, drafts });
    } catch (cause) {
      this.#update(chatId, { error: (cause as Error).message });
    } finally {
      this.#update(chatId, { saving: null });
    }
  }

  #activeChat(): string {
    const { chatId } = this.#snapshot;
    if (!chatId) {
      throw new Error("请先打开一个 ST 聊天");
    }
    this.open();
    if (this.#snapshot.readError) {
      throw new Error(this.#snapshot.readError);
    }
    return chatId;
  }

  #editableWork(id: string): WebsiteWork {
    const { drafts, saved, saving } = this.#snapshot;
    if (saving || this.#generation?.workId === id) {
      throw new Error("请等待当前操作完成");
    }
    const work = drafts.get(id) ?? saved.works.find((item) => item.id === id);
    if (!work) {
      throw new Error("作品不存在");
    }
    return work;
  }

  #editDraft(chatId: string, work: WebsiteWork): void {
    const drafts = new Map(this.#workspaces.get(chatId)!.drafts);
    drafts.set(work.id, work);
    this.#update(chatId, { drafts, error: null });
  }

  #sourceChanged = (): void => {
    const { context, characterRevision } = this.#dependencies.data.getSnapshot();
    const { available, sourceName, chatIdentity, scopeId } = context;
    const instance = JSON.stringify([available, sourceName, chatIdentity, scopeId]);
    const instanceChanged = instance !== this.#sourceInstance;
    if (instanceChanged || characterRevision !== this.#characterRevision) {
      this.#sourceInstance = instance;
      this.#characterRevision = characterRevision;
      this.#authorRevision++;
      if (instanceChanged && this.#generation) {
        this.stop();
      } else {
        this.#publish(this.#snapshot.chatId);
      }
    }
  };

  #chatChanged = (): void => {
    const chatId = this.#dependencies.chat.getSnapshot()?.id ?? null;
    const previous = this.#snapshot.chatId;
    this.stop();
    if (previous && chatId !== previous) {
      this.#releaseWorkspace(previous);
    }
    const retained = chatId && this.#workspaces.get(chatId);
    if (chatId && retained) {
      this.#loadWorkspace(chatId, retained);
      return;
    }
    this.#publish(chatId);
  };

  #releaseWorkspace(chatId: string): void {
    const workspace = this.#workspaces.get(chatId);
    if (workspace && !workspace.saving && !workspace.drafts.size && !workspace.instructions.size) {
      this.#workspaces.delete(chatId);
    }
  }

  #update(chatId: string, changes: Partial<Workspace>): void {
    const previous = this.#workspaces.get(chatId)!;
    const workspace = { ...previous, ...changes };
    // 只允许撤销尚未再次修改或保存的恢复操作。其他作品的操作不影响此记录。
    if (changes.drafts && !changes.recovery && previous.recovery.size) {
      workspace.recovery = new Map(
        [...previous.recovery].filter(
          ([id]) => previous.drafts.get(id) === workspace.drafts.get(id),
        ),
      );
    }
    this.#workspaces.set(chatId, workspace);
    if (this.#snapshot.chatId === chatId) {
      this.#publish(chatId);
    } else {
      this.#releaseWorkspace(chatId);
    }
  }

  #publish(chatId: string | null): void {
    this.#snapshot = {
      ...((chatId && this.#workspaces.get(chatId)) || emptyWorkspace),
      chatId,
      generation: this.#generation,
      authorRevision: this.#authorRevision,
    };
    for (const listener of this.#listeners) {
      listener();
    }
  }
}

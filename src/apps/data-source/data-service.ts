import {
  DataChangeMonitor,
  type DataChanges,
  type DataChangeSource,
} from "./data-change-monitor.ts";
import type { ChatContext } from "../../core/chat/public.ts";
import {
  characterSpaceOverrides,
  readCharacterOverrides,
  updateCharacterOverrides,
  type CharacterChanges,
} from "./character-overrides.ts";
import type { CharacterOverrideStorage } from "./ports/character-override-storage.ts";

import { readRelatedBackground } from "./read-related-background.ts";
import type { RelatedBackgroundRequest } from "./related-background.ts";
import type { DatabaseProvider } from "./ports/database-provider.ts";
import { DatabaseSession } from "./database-session.ts";
import type {
  DataAppPublic,
  DataScope,
  DataQuery,
  DataSourceSnapshot,
  DataVersion,
  DatabaseAccess,
} from "./public.ts";
import type {
  BrowseRequest,
  TablePage,
  RecordFilter,
  ChronicleFilter,
  ParticipantFilter,
} from "./story-model.ts";
import { StoryRecords } from "./story-records.ts";
import { browse, catalog } from "./browse.ts";
const binding = (scope: DataScope) => JSON.stringify([scope.chatIdentity, scope.scopeId]);

/** 统一绑定当前来源、宿主聊天及人物覆写。每次组合读取复用相同的归属校验。 */
export class PhoneDataService implements DataAppPublic, DatabaseAccess, DataChangeSource {
  readonly #changes = new DataChangeMonitor(this, (identity) => this.#matchesMemoryChat(identity));
  subscribeChanges = (listener: (change: DataChanges) => void) => this.#changes.subscribe(listener);
  readonly #provider: DatabaseProvider;
  readonly #listeners = new Set<() => void>();
  readonly #unsubscribe: (() => void)[];
  #snapshot: DataSourceSnapshot;
  readonly #characterStorage: CharacterOverrideStorage;
  readonly #savingChats = new Set<string>();
  readonly #chat: ChatContext;
  #characterRevision = 0;
  #hostGeneration = 0;
  readonly #matchesMemoryChat: (memoryChatIdentity: string | null) => boolean;
  readonly #database: DatabaseSession;
  #generation = 0;
  #revision = 0;

  constructor(
    provider: DatabaseProvider,
    characterStorage: CharacterOverrideStorage,
    chat: ChatContext,
    matchesMemoryChat: (memoryChatIdentity: string | null) => boolean,
  ) {
    this.#matchesMemoryChat = matchesMemoryChat;
    this.#chat = chat;
    this.#characterStorage = characterStorage;
    this.#provider = provider;
    this.#database = new DatabaseSession(
      provider,
      (scope) => this.#assertScope(scope),
      () => this.#publish(),
    );
    this.#snapshot = this.#currentState();
    this.#unsubscribe = [
      provider.subscribe(this.#sourceChanged),
      chat.subscribe(this.#hostChanged),
    ];
  }

  getSnapshot = (): DataSourceSnapshot => this.#snapshot;
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  captureVersion(scope: DataScope): DataVersion {
    this.#assertScope(scope);
    this.#characterChat();
    return {
      revision: this.#revision,
      characterRevision: this.#characterRevision,
      hostGeneration: this.#hostGeneration,
    };
  }
  assertVersion(scope: DataScope, version: DataVersion) {
    this.#assertScope(scope);
    if (
      version.revision !== this.#revision ||
      version.characterRevision !== this.#characterRevision ||
      version.hostGeneration !== this.#hostGeneration
    ) {
      throw new Error("取材期间资料或聊天已变化，请重新读取");
    }
    this.#characterChat();
  }
  async identity(scope: DataScope) {
    const { sourceId, scopeId, stableScopeId, name, schemaVersion, schemaKey, databaseKey } =
      await this.describe(scope);
    return { sourceId, scopeId, stableScopeId, name, schemaVersion, schemaKey, databaseKey };
  }
  directory(scope: DataScope) {
    return this.describe(scope);
  }
  async refresh(scope: DataScope) {
    this.#assertScope(scope);
    this.#sourceChanged();
    await this.describe(scope, { force: true });
  }
  /** 一个调用只读一个来源版本。包括分页和引用解析在内的每次查询都受同一绑定约束。 */
  async #read<R extends DataScope & { signal?: AbortSignal }, T>(
    request: R,
    operation: (records: StoryRecords, input: R) => Promise<T>,
  ): Promise<T> {
    // 在等待结构前固定所有筛选数组。AbortSignal 必须保留原引用。
    const input =
      "signal" in request
        ? { ...structuredClone({ ...request, signal: undefined }), signal: request.signal }
        : structuredClone(request);
    const scope = { chatIdentity: request.chatIdentity, scopeId: request.scopeId };
    const version = this.captureVersion(scope);
    const schema = await this.describe(scope);
    this.assertVersion(scope, version);
    const source = this.#provider.openReader(schema, async (sql, params) => {
      input.signal?.throwIfAborted();
      this.assertVersion(scope, version);
      const result = await this.query({ ...scope, sql, params });
      this.assertVersion(scope, version);
      return result;
    });
    const overrides = () =>
      characterSpaceOverrides(this.#readOverrides(this.#characterChat()), schema.stableScopeId);
    const result = await operation(new StoryRecords(source, overrides), input);
    this.assertVersion(scope, version);
    return result;
  }
  records(request: DataScope & TablePage) {
    return this.#read(request, (r, input) => r.source.page(input));
  }
  catalog(scope: DataScope) {
    return this.#read(scope, (r) => catalog(r.source));
  }
  browse(request: BrowseRequest) {
    return this.#read(request, (r, input) => browse(r.source, r.overrides(), input));
  }
  readCharacters(scope: DataScope, ids?: readonly string[]) {
    const selected = ids && [...ids];
    return this.#read(scope, (r) => r.people(selected));
  }
  readChronicles(request: DataScope & ChronicleFilter) {
    return this.#read(request, (r, input) => r.chronicles(input));
  }
  readChronicleIndex(request: DataScope & { endedBy: string }) {
    return this.#read(request, (r, input) => r.index(input.endedBy));
  }
  readPlotSummaries(request: DataScope & RecordFilter) {
    return this.#read(request, (r, input) => r.summaries(input));
  }
  readPlotRecap(scope: DataScope) {
    return this.#read(scope, (r) => r.recaps());
  }
  readStoryContext(scope: DataScope) {
    return this.#read(scope, (r) => r.story());
  }
  readInformationGaps(request: DataScope & ParticipantFilter & { status?: string }) {
    return this.#read(request, (r, input) => r.gaps(input));
  }
  readActiveInformationGaps(scope: DataScope) {
    return this.#read(scope, (r) => r.activeGaps());
  }
  readWorldState(scope: DataScope) {
    return this.#read(scope, (r) => r.world());
  }
  readRelationships(request: DataScope & ParticipantFilter) {
    return this.#read(request, (r, input) => r.relationships(input));
  }
  readLocations(request: DataScope & RecordFilter) {
    return this.#read(request, (r, input) => r.locations(input));
  }
  readItems(request: DataScope & RecordFilter & { holderIds?: readonly string[] }) {
    return this.#read(request, (r, input) => r.items(input));
  }
  readImportantEvents(request: DataScope & ParticipantFilter) {
    return this.#read(request, (r, input) => r.events(input));
  }
  readRelatedBackground(request: RelatedBackgroundRequest) {
    return this.#read(request, (r, input) => readRelatedBackground(r, input.participantIds));
  }
  async saveCharacter(
    request: DataScope,
    hostChatId: string | null,
    id: string,
    changes: CharacterChanges,
  ): Promise<void> {
    const scope = { ...request };
    if (!hostChatId) {
      throw new Error("当前没有可保存人物资料的聊天");
    }
    if (this.#savingChats.has(hostChatId)) {
      throw new Error("人物资料正在保存");
    }
    const submittedChanges = structuredClone(changes);
    this.#assertScope(scope);
    this.#assertHostChat(hostChatId);
    const generation = this.#generation;
    const hostGeneration = this.#hostGeneration;
    this.#savingChats.add(hostChatId);
    try {
      const schema = await this.describe(scope);
      const revision = this.#revision;
      const people = await this.readCharacters(scope, [id]);
      if (!people.length) {
        throw new Error("人物已不在当前资料范围内");
      }
      const assertCurrent = () => {
        this.#assertScope(scope, generation);
        this.#assertHostChat(hostChatId, hostGeneration);
        if (revision !== this.#revision) {
          throw new Error("资料已更新，请重新保存");
        }
      };
      assertCurrent();
      const saved = updateCharacterOverrides(
        this.#readOverrides(hostChatId),
        schema.stableScopeId,
        id,
        submittedChanges,
      );
      await this.#characterStorage.write(hostChatId, saved, assertCurrent);
      if (
        this.#chat.getSnapshot()?.id === hostChatId &&
        binding(this.#provider.getContext()) === binding(scope)
      ) {
        this.#characterRevision++;
        this.#publish();
      }
    } finally {
      this.#savingChats.delete(hostChatId);
    }
  }
  async readRecentChat(request: DataScope & { readonly count: number }) {
    request = { ...request };
    this.#assertScope(request);
    if (!Number.isSafeInteger(request.count) || request.count <= 0) {
      throw new Error("最近聊天条数须为正整数");
    }
    if (!this.#provider.readRecentChat) {
      throw new Error("资料来源缺少清洗聊天读取能力，请更新 STE Memory");
    }
    const generation = this.#generation;
    const result = await this.#provider.readRecentChat(request.count);
    this.#assertScope(request, generation);
    if (result.chatIdentity !== request.chatIdentity) {
      throw new Error("资料来源返回了其他聊天的消息");
    }
    return Object.freeze({
      chatIdentity: result.chatIdentity,
      cleaning: Object.freeze({ ...result.cleaning }),
      messages: Object.freeze(result.messages.map((message) => Object.freeze({ ...message }))),
    });
  }
  describe(request: DataScope, options?: { readonly force?: boolean }) {
    return this.#database.describe(request, options);
  }
  query(request: DataQuery) {
    return this.#database.query(request);
  }
  dispose(): void {
    this.#generation++;
    for (const unsubscribe of this.#unsubscribe) {
      unsubscribe();
    }
    this.#changes.reset();
    this.#database.invalidate(true);
    this.#listeners.clear();
  }
  #hostChanged = (): void => {
    this.#hostGeneration++;
    this.#changes.invalidate(true);
    this.#publish();
  };
  #sourceChanged = (): void => {
    const context = this.#provider.getContext();
    const changed = binding(context) !== binding(this.#snapshot.context) || !context.available;
    this.#changes.invalidate(changed);
    if (changed) {
      this.#generation++;
    }
    this.#revision++;
    this.#database.invalidate(changed);
    this.#publish();
  };
  #assertScope(request: DataScope, generation?: number): void {
    const context = this.#provider.getContext();
    if (
      binding(context) !== binding(this.#snapshot.context) ||
      context.available !== this.#snapshot.context.available
    ) {
      this.#sourceChanged();
    }
    if (
      (generation !== undefined && generation !== this.#generation) ||
      binding(request) !== binding(context)
    ) {
      throw new Error("资料或聊天已变化，本次查询已取消");
    }
  }
  #characterChat(): string | null {
    if (!this.#matchesMemoryChat(this.#provider.getContext().chatIdentity)) {
      throw new Error("正在切换聊天资料");
    }
    return this.#chat.getSnapshot()?.id ?? null;
  }
  #assertHostChat(chatId: string | null, generation = this.#hostGeneration): void {
    if (this.#characterChat() !== chatId || generation !== this.#hostGeneration) {
      throw new Error("当前聊天已变化");
    }
  }
  #readOverrides(chatId: string | null) {
    return readCharacterOverrides(
      chatId === null ? undefined : this.#characterStorage.read(chatId),
    );
  }

  #currentState(): DataSourceSnapshot {
    const context = this.#provider.getContext();
    return Object.freeze({
      context: Object.freeze({ ...context }),
      sourceId: this.#database.sourceId,
      revision: this.#revision,
      characterRevision: this.#characterRevision,
      hostChatId: this.#chat.getSnapshot()?.id ?? null,
      status: !context.available ? "unavailable" : this.#database.sourceId ? "ready" : "idle",
      stale: this.#database.stale,
      error: null,
      loadedAt: this.#database.loadedAt,
    });
  }
  #publish(): void {
    this.#snapshot = this.#currentState();
    for (const listener of this.#listeners) {
      listener();
    }
  }
}

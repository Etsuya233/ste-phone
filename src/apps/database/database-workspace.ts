import type {
  DatabaseAccess,
  SourceContext,
  DatabaseSchema,
  QueryResult,
  SqlValue,
} from "../data-source/public.ts";
export interface DatabaseEditor {
  readonly tab: "objects" | "sql";
  readonly search: string;
  readonly selected: string | null;
  readonly sql: string;
  readonly result: QueryResult | null;
  readonly resultStale: boolean;
  readonly queryError: string | null;
  readonly running: boolean;
  readonly scroll: Readonly<Record<string, number>>;
}
type EditorSession = Pick<DatabaseEditor, "tab" | "search" | "selected" | "sql" | "scroll">;
export interface DatabaseState {
  readonly context: SourceContext;
  readonly schema: DatabaseSchema | null;
  readonly status: "idle" | "loading" | "ready" | "error" | "unavailable";
  readonly stale: boolean;
  readonly error: string | null;
  readonly loadedAt: string | null;
  readonly editor: DatabaseEditor;
}
const emptyEditor = (): DatabaseEditor => ({
  tab: "objects",
  search: "",
  selected: null,
  sql: "SELECT * FROM characters LIMIT 50;",
  result: null,
  resultStale: false,
  queryError: null,
  running: false,
  scroll: {},
});
const binding = (context: SourceContext) => JSON.stringify([context.chatIdentity, context.scopeId]);

function queryMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  // 仅在数据库确认对象不存在时提示迁移，保留同名前缀的自定义表和 SQL 草稿。
  if (/no such (?:table|column): (?:\w+\.)?(?:src_|_?phone_)/i.test(message)) {
    return (
      message +
      '\n旧版别名和标准视图已移除。请从数据库列表选用 Memory 原表，例如 characters。记录身份列为 "$record_id" 和 "$stable_id"。'
    );
  }
  return message;
}

/** SQL 草稿与导航按范围保留，查询结果只在当前范围可用。 */
export class DatabaseWorkspace {
  readonly #data: DatabaseAccess;
  readonly #listeners = new Set<() => void>();
  readonly #sessions = new Map<string, EditorSession>();
  readonly #unsubscribe: () => void;
  #state: DatabaseState;
  #generation = 0;
  #revision: number;
  #loadedRevision = -1;
  constructor(data: DatabaseAccess) {
    this.#data = data;
    const snapshot = data.getSnapshot();
    this.#revision = snapshot.revision;
    this.#state = {
      context: snapshot.context,
      schema: null,
      status: snapshot.context.available ? "idle" : "unavailable",
      stale: false,
      error: null,
      loadedAt: null,
      editor: emptyEditor(),
    };
    this.#unsubscribe = data.subscribe(this.#changed);
  }
  getState = (): DatabaseState => this.#state;
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
  async load(force = false): Promise<void> {
    if (!force && this.#state.schema && this.#loadedRevision === this.#revision) {
      return;
    }
    const revision = this.#revision;
    const context = this.#data.getSnapshot().context;
    const generation = this.#generation;
    this.#publish({ ...this.#state, status: "loading", error: null });
    try {
      const schema = await this.#data.describe(context, { force });
      if (generation !== this.#generation) {
        return;
      }
      this.#loadedRevision = revision;
      this.#publish({
        ...this.#state,
        schema,
        status: "ready",
        stale: revision !== this.#revision || this.#state.editor.resultStale,
        loadedAt: new Date().toISOString(),
      });
    } catch (error) {
      if (generation === this.#generation) {
        this.#publish({
          ...this.#state,
          status: context.available ? "error" : "unavailable",
          error: error instanceof Error ? error.message : String(error),
        });
      }
      throw error;
    }
  }
  edit(patch: Partial<DatabaseEditor>): void {
    const editor = { ...this.#state.editor, ...patch };
    this.#publish({ ...this.#state, editor });
  }
  async execute(): Promise<void> {
    if (this.#state.editor.running) {
      return;
    }
    const generation = this.#generation;
    const revision = this.#revision;
    const sql = this.#state.editor.sql;
    this.edit({ running: true, queryError: null });
    try {
      const result = await this.query(sql);
      if (generation !== this.#generation) {
        return;
      }
      this.edit({
        result,
        resultStale: revision !== this.#revision,
        running: false,
        queryError: null,
      });
      this.#publish({ ...this.#state, stale: this.#state.editor.resultStale });
    } catch (error) {
      if (generation === this.#generation) {
        this.edit({
          running: false,
          queryError: queryMessage(error),
        });
      }
    }
  }
  async query(sql: string, params?: Readonly<Record<string, SqlValue>>): Promise<QueryResult> {
    const context = this.#state.context;
    await this.load();
    return this.#data.query({ ...context, sql, params });
  }
  dispose(): void {
    this.#generation++;
    this.#unsubscribe();
    this.#listeners.clear();
  }
  #changed = (): void => {
    const snapshot = this.#data.getSnapshot();
    const context = snapshot.context;
    const previous = binding(this.#state.context);
    const next = binding(context);
    const changed = previous !== next || context.available !== this.#state.context.available;
    if (!changed && snapshot.revision === this.#revision) {
      return;
    }
    this.#revision = snapshot.revision;
    if (changed) {
      // 切换范围时让迟到的执行结果失效，只留下可继续编辑的内容。
      this.#generation++;
      const { tab, search, selected, sql, scroll } = this.#state.editor;
      const defaults = emptyEditor();
      if (
        tab !== defaults.tab ||
        search ||
        selected ||
        sql !== defaults.sql ||
        Object.keys(scroll).length
      ) {
        this.#sessions.set(previous, { tab, search, selected, sql, scroll });
      } else {
        this.#sessions.delete(previous);
      }
      const editor = { ...defaults, ...this.#sessions.get(next) };
      this.#sessions.delete(next);
      this.#publish({
        context,
        schema: null,
        status: context.available ? "idle" : "unavailable",
        stale: false,
        error: null,
        loadedAt: null,
        editor,
      });
    } else {
      const editor = { ...this.#state.editor, resultStale: this.#state.editor.result !== null };
      this.#publish({
        ...this.#state,
        context,
        stale: this.#state.schema !== null || editor.resultStale,
        editor,
      });
    }
  };
  #publish(state: DatabaseState): void {
    this.#state = state;
    for (const listener of this.#listeners) {
      listener();
    }
  }
}

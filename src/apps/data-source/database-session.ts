import type { DatabaseSchema } from "./database.ts";
import type { DatabaseProvider } from "./ports/database-provider.ts";
import type { DataScope, DataQuery } from "./public.ts";

/** 编辑器和业务查询共用结构缓存。结构就绪只更新连接状态，不产生新的来源修订。 */
export class DatabaseSession {
  readonly #provider: DatabaseProvider;
  readonly #check: (scope: DataScope) => void;
  readonly #publish: () => void;
  #pending?: Promise<DatabaseSchema>;
  #generation = 0;
  #revision = 0;
  #schema: DatabaseSchema | null = null;
  #dirty = true;
  loadedAt: string | null = null;
  constructor(provider: DatabaseProvider, check: (scope: DataScope) => void, publish: () => void) {
    this.#provider = provider;
    this.#check = check;
    this.#publish = publish;
  }
  get sourceId() {
    return this.#schema?.sourceId ?? null;
  }
  get stale() {
    return this.#dirty && !!this.#schema;
  }
  invalidate(bindingChanged: boolean) {
    this.#revision++;
    this.#dirty = true;
    this.#pending = undefined;
    if (bindingChanged) {
      this.#generation++;
      this.#schema = null;
      this.loadedAt = null;
    }
  }
  #assertScope(scope: DataScope, generation = this.#generation) {
    this.#check(scope);
    if (generation !== this.#generation) {
      throw new Error("资料或聊天已变化，本次查询已取消");
    }
  }
  async describe(
    request: DataScope,
    options: { readonly force?: boolean } = {},
  ): Promise<DatabaseSchema> {
    request = { ...request };
    this.#assertScope(request);
    if (!this.#provider.getContext().available) {
      throw new Error(this.#provider.getContext().message ?? "数据源不可用");
    }
    if (this.#pending) {
      return this.#pending;
    }
    if (!options.force && !this.#dirty && this.#schema) {
      return this.#schema;
    }
    const generation = this.#generation;
    const revision = this.#revision;
    const pending = (async () => {
      const schema = await this.#provider.describe();
      this.#assertScope(request, generation);
      if (schema.scopeId !== request.scopeId) {
        throw new Error("数据源返回了其他记忆空间的结构");
      }
      if (revision !== this.#revision) {
        throw new Error("读取结构时资料已变化");
      }
      await this.#provider.register(schema);
      this.#assertScope(request, generation);
      for (const object of schema.objects) {
        for (const column of object.columns) {
          if (column.reference) {
            Object.freeze(column.reference);
          }
          Object.freeze(column);
        }
        Object.freeze(object.columns);
        Object.freeze(object);
      }
      Object.freeze(schema.objects);
      Object.freeze(schema);
      if (revision !== this.#revision) {
        throw new Error("注册期间资料已变化");
      }
      this.#schema = schema;
      this.#dirty = false;
      this.loadedAt = new Date().toISOString();
      this.#publish();
      return schema;
    })().finally(() => {
      if (this.#pending === pending) {
        this.#pending = undefined;
      }
    });
    this.#pending = pending;
    return pending;
  }
  async query(request: DataQuery) {
    // 跨越异步结构检查时，保留调用方提交时的参数。
    request = { ...request, params: request.params ? { ...request.params } : undefined };
    this.#assertScope(request);
    const generation = this.#generation;
    const schema = await this.describe(request);
    this.#assertScope(request, generation);
    const result = await this.#provider.query(schema, request.sql, request.params);
    this.#assertScope(request, generation);
    // 保持已交付的结果副本不随来源更新。
    return Object.freeze({
      ...result,
      columns: Object.freeze([...result.columns]),
      rows: Object.freeze(result.rows.map((row) => Object.freeze([...row]))),
    });
  }
}

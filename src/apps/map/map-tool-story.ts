import {
  formatStoryContext,
  type DataAppPublic,
  type DatabaseSchema,
  type DataScope,
} from "../data-source/public.ts";
import { mapScope, stableMapKey } from "./map-context.ts";

const MAX_PAGE_SIZE = 50;
const MAX_OFFSET = 100_000;

/** 各工具调用可以读取最新资料，同一次读取必须在同一聊天及加载实例内完成。 */
function bindStoryReads(data: DataAppPublic, signal: AbortSignal, expectedScopeKey?: string) {
  const initial = data.getSnapshot().context;
  let binding: string | undefined;
  return async function read<T>(operation: (scope: DataScope) => Promise<T>) {
    signal.throwIfAborted();
    const scope = mapScope(data);
    if (scope.chatIdentity !== initial.chatIdentity || scope.scopeId !== initial.scopeId) {
      throw new Error("地图取材期间资料空间已变化");
    }
    const version = data.captureVersion(scope);
    const schema = await data.identity(scope);
    signal.throwIfAborted();
    data.assertVersion(scope, version);
    const stableKey = stableMapKey(schema);
    if (expectedScopeKey !== undefined && stableKey !== expectedScopeKey) {
      throw new Error("地图取材期间稳定资料空间已变化");
    }
    const key = JSON.stringify([stableKey, schema.databaseKey]);
    if (binding !== undefined && binding !== key) {
      throw new Error("地图取材期间资料空间已变化");
    }
    binding = key;
    const result = await operation(scope);
    signal.throwIfAborted();
    data.assertVersion(scope, version);
    return result;
  };
}

/** 仅将可供模型理解的源表字段传给工具，排除内部显示配置。 */
function storyDirectory(schema: DatabaseSchema) {
  return {
    sourceId: schema.sourceId,
    stableScopeId: schema.stableScopeId,
    tables: schema.objects.map(({ name, description, columns }) => ({
      name,
      description,
      columns: columns.map(({ name, type, description, reference }) => ({
        name,
        type,
        description,
        reference,
      })),
    })),
  };
}

export function createMapStoryReader(
  data: DataAppPublic,
  signal: AbortSignal,
  expectedScopeKey?: string,
) {
  const memoryIds = new Set<string>();
  const read = bindStoryReads(data, signal, expectedScopeKey);
  return {
    memoryIds,
    async directory() {
      return storyDirectory(await read((scope) => data.directory(scope)));
    },
    async records(table: string, limit: number, offset: number) {
      if (
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > MAX_PAGE_SIZE ||
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        offset > MAX_OFFSET
      ) {
        throw new Error(
          `资料分页要求 limit 为 1–${MAX_PAGE_SIZE}，offset 为 0–${MAX_OFFSET} 的整数`,
        );
      }
      const page = await read((scope) => data.records({ ...scope, table, limit, offset }));
      // 完整校验后才授权本轮确实返回给模型的稳定身份。
      const ids = page.rows.map((row) => {
        const id = row["$stable_id"];
        if (typeof id !== "string" || !id) {
          throw new Error(`剧情资料表缺少稳定记录身份：${table}`);
        }
        return id;
      });
      for (const id of ids) {
        memoryIds.add(id);
      }
      return page;
    },
    async summary() {
      const story = await read((scope) => data.readStoryContext(scope));
      return { summary: formatStoryContext(story) };
    },
  };
}

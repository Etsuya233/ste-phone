import type { AgentTool, AgentToolParams } from "@earendil-works/pi-agent-core";
import { Check, Errors } from "typebox/value";
import { StoryQueries, type StoryToolOptions } from "./queries.ts";
import { schemas } from "./parameters.ts";
export type { StoryToolOptions } from "./queries.ts";

/** 资料读取有些由宿主执行，不能在途中取消。停止等待时不再向 Pi 交付迟到内容。 */
async function readWhileActive(signal: AbortSignal, read: () => Promise<unknown>) {
  signal.throwIfAborted();
  const cancelled = Promise.withResolvers<never>();
  const abort = () => cancelled.reject(signal.reason);
  signal.addEventListener("abort", abort, { once: true });
  try {
    return await Promise.race([read(), cancelled.promise]);
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

function bindTools(options: StoryToolOptions) {
  const { data, scope } = options;
  // 聊天归属固定，每次查询使用当前资料版本。版本变化后不再复用旧的信息差。
  let cached = data.captureVersion(scope);
  let queries = new StoryQueries(options);
  return function define<S extends (typeof schemas)[keyof typeof schemas]>(
    name: string,
    label: string,
    description: string,
    parameters: S,
    query: (
      queries: StoryQueries,
      params: AgentToolParams<S>,
      signal: AbortSignal,
    ) => Promise<unknown>,
  ): AgentTool<S> {
    return {
      name,
      label,
      description,
      parameters,
      prepareArguments(args) {
        if (!Check(parameters, args)) {
          const errors = Errors(parameters, args).map((e) => e.instancePath + " " + e.message);
          throw new Error("资料查询参数不符合结构：" + errors.join("，"));
        }
        return args as AgentToolParams<S>;
      },
      async execute(_id, args, callSignal) {
        const signal = callSignal ? AbortSignal.any([callSignal, options.signal]) : options.signal;
        signal.throwIfAborted();
        const version = data.captureVersion(scope);
        if (version.hostGeneration !== cached.hostGeneration) {
          throw new Error("取材期间聊天已变化");
        }
        if (
          version.revision !== cached.revision ||
          version.characterRevision !== cached.characterRevision
        ) {
          queries = new StoryQueries(options);
          cached = version;
        }
        let details;
        try {
          if ("table" in args && args.table === "information_gap") {
            throw new Error("相关有效信息差随查询自动提供，不支持读取原表");
          }
          const value = await readWhileActive(signal, () => query(queries, args, signal));
          details = { ok: true, value };
        } catch (error) {
          details = {
            ok: false,
            error: {
              code: name + "_failed",
              message: error instanceof Error ? error.message : String(error),
            },
          };
        }
        signal.throwIfAborted();
        data.assertVersion(scope, version);
        return { content: [{ type: "text", text: JSON.stringify(details) }], details };
      },
    };
  };
}

/** 工具只能访问本轮绑定的资料空间，模型不能指定聊天或操作其他存储。 */
export function createStoryTools(options: StoryToolOptions): AgentTool[] {
  const { data, signal, actorId } = options;
  const { chatIdentity, scopeId } = options.scope;
  const participantIds = [...new Set(options.participantIds)];
  if (!participantIds.includes(actorId)) {
    throw new Error("扮演者必须是当前参与人物");
  }
  const input = { data, signal, actorId, participantIds, scope: { chatIdentity, scopeId } };
  const tool = bindTools(input);
  return [
    tool(
      "get_participants",
      "读取参与人物",
      "用 {} 获取参与人物的有效档案、相互关系和相关信息差。可指定部分参与人物或所需栏目。保留 A/B 顺序和单方态度，信息差随资料返回。",
      schemas.participants,
      (queries, args) => queries.participants(args),
    ),
    tool(
      "get_story_context",
      "查阅剧情背景",
      "按 include 选取世界状态（默认）、前情提要 plot_recap、剧情前情 story_context（含提要和最近3条，用 nextOffset 向前翻页）或近期 ST 消息 recent_chat（默认10条）。资料不代表人物知情。",
      schemas.story,
      (queries, args) => queries.story(args),
    ),
    tool(
      "list_tables",
      "查看资料目录",
      "列出当前资料空间可检索的表键、名称和记录数。",
      schemas.tables,
      (queries) => queries.tables(),
    ),
    tool(
      "browse_records",
      "检索剧情资料",
      "按表键和可选关键词检索，返回摘要与稳定 ID。relationships、items、chronicle、important_events 可按 characterIds 中任一人物关联筛选。用 nextOffset 翻页。",
      schemas.browse,
      (queries, args, signal) => queries.browse(args, signal),
    ),
    tool(
      "get_records",
      "读取资料详情",
      "按表键和稳定 ID 读取详情及引用。使用 browse_records 返回的 ID。",
      schemas.records,
      (queries, args, signal) => queries.records(args, signal),
    ),
    tool(
      "get_related_background",
      "查阅人物关联背景",
      "按人物稳定 ID 查关系、持有物品、相关事件、地点和其他人物索引，默认参与人物。各类独立分页，持有不等于所有。",
      schemas.related,
      (queries, args) => queries.related(args),
    ),
  ];
}

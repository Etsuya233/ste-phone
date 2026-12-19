import type { AiTransport } from "../../core/ai/public.ts";
import type { ChatContext } from "../../core/chat/public.ts";
import type { DataAppPublic, DataScope } from "../data-source/public.ts";
import type { GameStorage } from "./game-save.ts";
import { gameModels, type ModelSource } from "../game-center/public.ts";

export interface GameDependencies extends ModelSource {
  transport: AiTransport;
  chat: ChatContext;
  data: DataAppPublic;
  storage: GameStorage;
}

// 同名重载会替换聊天对象。只有来源变化才释放运行中的 Agent，资料修订只刷新人物名单。
export function readerSource({ chat, data }: GameDependencies) {
  const current = chat.getSnapshot();
  const { context, revision, characterRevision, sourceId } = data.getSnapshot();
  const { chatIdentity, scopeId, available } = context;
  return {
    chat: current,
    binding: JSON.stringify([chatIdentity, scopeId, available, sourceId]),
    version: JSON.stringify([revision, characterRevision]),
    scope: current && chatIdentity && scopeId && available ? { chatIdentity, scopeId } : undefined,
    error: context.message || "请打开有 Memory 人物资料的聊天",
  };
}

// 查询用当前资料实例，存档用稳定空间 ID 和 ST 聊天文件身份。刷新人物资料不会回滚正在玩的对局。
export async function readGameData(
  { chat, data, storage }: GameDependencies,
  scope: DataScope,
  currentKey?: string,
) {
  const chatId = chat.getSnapshot()!.id;
  const [profiles, identity] = await Promise.all([
    data.readCharacters(scope),
    data.identity(scope),
  ]);
  const key = JSON.stringify([chatId, identity.sourceId, identity.stableScopeId]);
  const people = profiles.map(({ id, name, avatar }) => ({ id, name, avatar }));
  const saved = currentKey === key ? undefined : await storage.load(key);
  return { key, people, saved };
}

// 与运行中的换模型规则共用同一个判断，不保存 API Key 或请求头。
export function conversationBinding(deps: ModelSource, selected: { id: string; model: string }) {
  const { baseUrl } = deps.connections.getConnection(selected.id);
  return JSON.stringify([
    selected.id,
    selected.model,
    baseUrl,
    deps.modelPreference.mindReaderStoryTools(),
  ]);
}

// 连接列表和应用偏好可以来自同一次设置保存。合并重复通知，模型变化时停止旧会话。
export function watchReaderModels(
  deps: ModelSource,
  update: (models: ReturnType<typeof gameModels>, changed: boolean) => void,
) {
  let prior = gameModels(deps);
  let binding = prior.selected && conversationBinding(deps, prior.selected);
  function refresh() {
    const next = gameModels(deps);
    const nextBinding = next.selected && conversationBinding(deps, next.selected);
    const changed = nextBinding !== binding;
    if (
      !changed &&
      prior.connections === next.connections &&
      prior.selected === next.selected &&
      prior.defaultId === next.defaultId &&
      prior.override === next.override
    ) {
      return;
    }
    binding = nextBinding;
    prior = next;
    update(next, changed);
  }
  deps.connections.subscribe(refresh);
  deps.modelPreference.subscribe(refresh);
}

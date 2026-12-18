import { gameModels, type ModelSource } from "../game-center/public.ts";
import type { DataAppPublic, DataScope } from "../data-source/public.ts";
// 连接列表和应用偏好可以来自同一次设置保存。合并重复通知，模型变化时中止旧决策。
export function watchReaderModels(
  deps: ModelSource,
  update: (models: ReturnType<typeof gameModels>, changed: boolean) => void,
) {
  // 连接摘要不含地址。只比较当前连接的 URL，不把凭据放入页面快照。
  const address = (models: ReturnType<typeof gameModels>) =>
    models.selected && deps.connections.getConnection(models.selected.id).baseUrl;
  let prior = gameModels(deps);
  let priorUrl = address(prior);
  let storyTools = deps.modelPreference.mindReaderStoryTools();
  function refresh() {
    const next = gameModels(deps);
    const enabled = deps.modelPreference.mindReaderStoryTools();
    const nextUrl = address(next);
    const changed =
      nextUrl !== priorUrl ||
      enabled !== storyTools ||
      prior.selected?.id !== next.selected?.id ||
      prior.selected?.model !== next.selected?.model;
    if (
      !changed &&
      prior.connections === next.connections &&
      prior.selected === next.selected &&
      prior.defaultId === next.defaultId &&
      prior.override === next.override
    ) {
      return;
    }
    priorUrl = nextUrl;
    storyTools = enabled;
    prior = next;
    update(next, changed);
  }
  deps.connections.subscribe(refresh);
  deps.modelPreference.subscribe(refresh);
}

export interface GameScope {
  query: DataScope;
  chatId: string;
  space: string;
}

export async function readRoster(data: DataAppPublic, query: DataScope) {
  const [identity, profiles] = await Promise.all([
    data.identity(query),
    data.readCharacters(query),
  ]);
  // 与旧存档保持相同的稳定空间键，只有人物身份和头像进入对局。
  return {
    space: JSON.stringify([identity.sourceId, identity.stableScopeId]),
    people: profiles.map(({ id, name, avatar }) => ({ id, name, avatar })),
  };
}

import type { AppId } from "../../core/launcher/catalog.ts";
import type { ModelConnectionsReader, GameModelPreference } from "../settings/public.ts";

export interface ModelSource {
  appId: AppId;
  connections: ModelConnectionsReader;
  modelPreference: GameModelPreference;
}

// 工具调用和空闲提醒都可能产生额外费用，游戏只使用玩家明确选择的连接。
export function gameModels(deps: ModelSource) {
  const { connections } = deps.connections.getSnapshot();
  const defaultId = deps.modelPreference.getSnapshot();
  const override = deps.modelPreference.getOverride(deps.appId);
  // 已删除的专用连接仍是明确选择，不能静默换成另一家提供商。
  const id = override ?? defaultId;
  const selected = connections.find((item) => item.id === id);
  return {
    connections,
    selected,
    override,
    defaultId,
    storyTools: deps.modelPreference.storyToolsEnabled(),
    missing: !!id && !selected,
    requestLimit: deps.modelPreference.getRequestLimit(),
  };
}

// 连接列表和应用偏好可以来自同一次设置保存。合并重复通知，模型或资料权限变化时中止旧决策。
export function watchGameModels(
  deps: ModelSource,
  update: (models: ReturnType<typeof gameModels>, changed: boolean) => void,
) {
  let prior = gameModels(deps);
  function refresh() {
    const next = gameModels(deps);
    if (
      prior.connections === next.connections &&
      prior.selected === next.selected &&
      prior.defaultId === next.defaultId &&
      prior.override === next.override &&
      prior.storyTools === next.storyTools &&
      prior.requestLimit === next.requestLimit
    ) {
      return;
    }
    const changed =
      prior.storyTools !== next.storyTools ||
      prior.selected?.id !== next.selected?.id ||
      prior.selected?.model !== next.selected?.model;
    prior = next;
    update(next, changed);
  }
  deps.connections.subscribe(refresh);
  deps.modelPreference.subscribe(refresh);
}

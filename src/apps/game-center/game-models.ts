import type { AppId } from "../../core/launcher/catalog.ts";
import type { ModelConnectionsReader, GameModelPreference } from "../settings/public.ts";

export interface ModelSource {
  appId: AppId;
  connections: ModelConnectionsReader;
  modelPreference: GameModelPreference;
}

// 一次互动可能产生多次请求，游戏只使用玩家明确选择的连接。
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
    missing: !!id && !selected,
  };
}

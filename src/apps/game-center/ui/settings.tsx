import { useState, useSyncExternalStore } from "react";
import { GroupedList, ListCell, Switch } from "../../../frontend/foundation/foundation.tsx";
import type { GameModelPreference, ModelConnectionsReader } from "../../settings/public.ts";
import { ModelRow } from "../../../frontend/games/model-row.tsx";
import { RequestLimit } from "../../../frontend/games/game-activity.tsx";
import type { AppId } from "../../../core/launcher/catalog.ts";

export function GameSettings({
  preferences,
  connections,
  onOpen,
  limit,
}: {
  preferences: GameModelPreference;
  connections: ModelConnectionsReader;
  onOpen: (id: AppId) => void;
  limit: number | null;
}) {
  const items = useSyncExternalStore(connections.subscribe, connections.getSnapshot).connections;
  const id = useSyncExternalStore(preferences.subscribe, preferences.getSnapshot);
  const enabled = useSyncExternalStore(preferences.subscribe, preferences.storyToolsEnabled);

  const [error, setError] = useState("");
  function update(save: () => void) {
    try {
      save();
      setError("");
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  return (
    <div className="game-settings">
      <GroupedList
        title="模型连接"
        description="各游戏可以单独选择 API，未指定时跟随游戏默认连接。"
      >
        <ModelRow
          label="游戏默认 API"
          connections={items}
          value={id}
          onSelect={(value) => {
            if (value) {
              preferences.select(value);
            }
          }}
        />
        {!items.length && (
          <ListCell title="在手机设置中添加连接" onClick={() => onOpen("settings")} />
        )}
      </GroupedList>
      <GroupedList
        title="Agent"
        description="允许查询后，人物、关系和剧情资料会按需发给所选模型。切换权限会停止当前回应和提醒。"
      >
        <RequestLimit
          key={String(limit)}
          limit={limit}
          onSave={(value) => preferences.setRequestLimit(value)}
        />
        <Switch
          label="允许查询剧情资料"
          checked={enabled}
          onCheckedChange={(value) => update(() => preferences.setStoryTools(value))}
        />
      </GroupedList>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

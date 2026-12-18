import { useSyncExternalStore } from "react";
import { GroupedList, ListCell } from "../../../frontend/foundation/foundation.tsx";
import type { GameModelPreference, ModelConnectionsReader } from "../../settings/public.ts";
import { ModelRow } from "../../../frontend/games/model-row.tsx";
import { AgentSettings } from "../../../frontend/games/agent-settings.tsx";
import type { AppId } from "../../../core/launcher/catalog.ts";

export function GameSettings({
  preferences,
  connections,
  onOpen,
}: {
  preferences: GameModelPreference;
  connections: ModelConnectionsReader;
  onOpen: (id: AppId) => void;
}) {
  const items = useSyncExternalStore(connections.subscribe, connections.getSnapshot).connections;
  const id = useSyncExternalStore(preferences.subscribe, preferences.getSnapshot);

  return (
    <div className="game-settings">
      <GroupedList title="模型连接">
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
      <AgentSettings preferences={preferences} />
    </div>
  );
}

import { useState, useSyncExternalStore } from "react";
import { GroupedList, AppPage, Notice, Switch } from "../../../frontend/foundation/foundation.tsx";
import { AgentSettings } from "../../../frontend/games/agent-settings.tsx";
import { ModelRow } from "../../../frontend/games/model-row.tsx";
import type { GamePageProps } from "./game-page.tsx";

export function MindReaderSettings({ state, service, navigation }: GamePageProps) {
  const { connections, override, defaultId } = state.models;
  const { preferences } = service;
  const storyTools = useSyncExternalStore(preferences.subscribe, preferences.mindReaderStoryTools);
  const [error, setError] = useState("");

  function changeTools(value: boolean) {
    try {
      preferences.setMindReaderStoryTools(value);
      setError("");
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  return (
    <AppPage
      className="agent-overview games-settings-page"
      title="读心术设置"
      back={{ label: "返回", onClick: navigation.pop }}
    >
      <div className="game-settings">
        <GroupedList title="模型与资料">
          <ModelRow
            label="读心术 API"
            connections={connections}
            value={override}
            inherited={defaultId}
            onSelect={(id) => service.selectModel(id)}
          />
          <Switch label="允许查询剧情资料" checked={storyTools} onCheckedChange={changeTools} />
        </GroupedList>
        {error && <Notice tone="error">{error}</Notice>}
        <AgentSettings preferences={preferences} />
      </div>
    </AppPage>
  );
}

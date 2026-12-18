import { AgentSettings } from "../../../frontend/games/agent-settings.tsx";
import { useEffect, useSyncExternalStore } from "react";
import { NavigationStack } from "../../../frontend/foundation/foundation.tsx";
import type { MindReaderService } from "../game-service.ts";
import type { GameRoute } from "./game-page.tsx";
import { GamesLobby } from "./lobby.tsx";
import { GameClues } from "./game-chat.tsx";
import { MindReader } from "./game-board.tsx";
import { AgentHistoryPage } from "../../../frontend/agent/agent-history.tsx";

export function MindReaderApp({
  service,
  active,
  onHome,
}: {
  service: MindReaderService;
  active: boolean;
  onHome: () => void;
}) {
  const state = useSyncExternalStore(service.subscribe, service.getSnapshot);
  useEffect(() => {
    service.open();
  }, [service]);
  return (
    <NavigationStack<GameRoute>
      key={state.launchKey}
      active={active}
      initialRoutes={state.game ? [{ page: "home" }, { page: "play" }] : [{ page: "home" }]}
    >
      {(route, navigation) => {
        const props = { service, state, navigation };
        switch (route.page) {
          case "home":
            return <GamesLobby {...props} onHome={onHome} />;
          case "clues":
            return <GameClues {...props} />;
          case "play":
            return <MindReader {...props} />;
          case "activity":
            return (
              <AgentHistoryPage
                activity={service.activity}
                active={navigation.current}
                onBack={navigation.pop}
              >
                <div className="game-settings">
                  <AgentSettings preferences={service.preferences} />
                </div>
              </AgentHistoryPage>
            );
        }
      }}
    </NavigationStack>
  );
}

import { AgentSettings } from "../../../frontend/games/agent-settings.tsx";
import { useEffect, useSyncExternalStore } from "react";
import { NavigationStack } from "../../../frontend/foundation/foundation.tsx";
import type { MindReaderEntry } from "../entry.ts";
import type { GameRoute } from "./game-page.tsx";
import { GamesLobby } from "./lobby.tsx";
import { GameHistory, GameReview } from "./game-history.tsx";
import { MindReader } from "./game-board.tsx";
import { AgentHistoryPage } from "../../../frontend/agent/agent-history.tsx";

export function MindReaderApp({
  entry,
  active,
  onHome,
}: {
  entry: MindReaderEntry;
  active: boolean;
  onHome: () => void;
}) {
  const { service, target } = entry;
  const state = useSyncExternalStore(service.subscribe, service.getSnapshot);
  useEffect(() => {
    service.open();
  }, [service]);
  return (
    <NavigationStack<GameRoute>
      key={JSON.stringify([state.scopeKey, entry.launchKey])}
      active={active}
      initialRoutes={
        target && state.games.some((game) => game.id === target.id)
          ? target.page === "review"
            ? [{ page: "home" }, { page: "history" }, target]
            : [{ page: "home" }, target]
          : [{ page: "home" }]
      }
    >
      {(route, navigation) => {
        const props = { service, state, navigation };
        switch (route.page) {
          case "home":
            return <GamesLobby {...props} onHome={onHome} />;
          case "history":
            return <GameHistory {...props} />;
          case "review":
          case "clues":
            return <GameReview {...props} id={route.id} clues={route.page === "clues"} />;
          case "play":
            return <MindReader {...props} id={route.id} />;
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

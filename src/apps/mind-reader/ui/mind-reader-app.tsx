import { AgentSettings } from "../../../frontend/games/agent-settings.tsx";
import { useEffect, useSyncExternalStore } from "react";
import { NavigationStack } from "../../../frontend/foundation/foundation.tsx";
import { usePhoneFonts } from "../../../frontend/foundation/use-phone-fonts.ts";
import type { MindReaderService } from "../game-service.ts";
import type { GameRoute } from "./game-page.tsx";
import { GamesLobby } from "./lobby.tsx";
import { GameClues } from "./game-chat.tsx";
import { MindReader } from "./game-board.tsx";
import { MindReaderSettings } from "./reader-settings.tsx";
import { AgentPage, AgentHistoryPage } from "../../../frontend/agent/agent-history.tsx";

export function MindReaderApp({
  service,
  active,
  onHome,
}: {
  service: MindReaderService;
  active: boolean;
  onHome: () => void;
}) {
  usePhoneFonts("paper");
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
          case "settings":
            return <MindReaderSettings {...props} />;
          case "activity":
            return (
              <AgentPage
                activity={service.activity}
                active={navigation.current}
                onBack={navigation.pop}
                onHistory={() => navigation.push({ page: "history" })}
              >
                <AgentSettings preferences={service.preferences} />
              </AgentPage>
            );
          case "history":
            return (
              <AgentHistoryPage
                activity={service.activity}
                active={navigation.current}
                onBack={navigation.pop}
              />
            );
        }
      }}
    </NavigationStack>
  );
}

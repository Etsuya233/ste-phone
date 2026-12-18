import { useEffect, useSyncExternalStore } from "react";
import { NavigationStack } from "../../../frontend/foundation/foundation.tsx";
import type { GameService } from "../game-service.ts";
import type { GameRoute } from "./game-page.tsx";
import { GamesLobby } from "./games-lobby.tsx";
import { GameHistory, GameReview } from "./game-history.tsx";
import { MindReader } from "./mind-reader.tsx";
import { GameActivityHistory } from "./game-activity.tsx";

export function GamesApp({
  service,
  active,
  onHome,
}: {
  service: GameService;
  active: boolean;
  onHome: () => void;
}) {
  const state = useSyncExternalStore(service.subscribe, service.getSnapshot);
  useEffect(() => {
    service.open();
  }, [service]);
  return (
    <NavigationStack<GameRoute>
      key={state.scopeKey}
      active={active}
      initialRoutes={[{ page: "home" }]}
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
            return <GameActivityHistory {...props} id={route.id} />;
        }
      }}
    </NavigationStack>
  );
}

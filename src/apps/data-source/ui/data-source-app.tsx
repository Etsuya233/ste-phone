import { useSyncExternalStore } from "react";
import {
  NavigationStack,
  type Navigation,
} from "../../../frontend/foundation/navigation-stack.tsx";
import type { BrowseTable, CharacterProfile, DataScope, DataSourceSnapshot } from "../public.ts";
import type { PhoneDataService } from "../data-service.ts";
import { CharacterEditor } from "./character-editor.tsx";
import { DataBrowser } from "./data-browser.tsx";
import { RecordDetail } from "./record-detail.tsx";
import { StorySummaryPage } from "./story-summary-page.tsx";
import { useDataRead } from "./use-data-read.ts";

export type Route =
  | { page: "browse"; table?: string; characterId?: string }
  | { page: "detail"; table: string; id: string; back: string }
  | { page: "summary" }
  | { page: "edit"; person: CharacterProfile; scope: DataScope; hostChatId: string };

export interface DataPageProps {
  source: PhoneDataService;
  state: DataSourceSnapshot;
  navigation: Navigation<Route>;
  tables: readonly BrowseTable[];
}

export function DataSourceApp({
  source,
  onHome,
  active,
}: {
  source: PhoneDataService;
  onHome(): void;
  active: boolean;
}) {
  const state = useSyncExternalStore(source.subscribe, source.getSnapshot);
  return (
    <DataSession
      key={JSON.stringify([state.hostChatId, state.context.chatIdentity, state.context.scopeId])}
      source={source}
      state={state}
      onHome={onHome}
      active={active}
    />
  );
}

function DataSession({
  source,
  state,
  active,
  onHome,
}: {
  source: PhoneDataService;
  state: DataSourceSnapshot;
  onHome(): void;
  active: boolean;
}) {
  const catalog = useDataRead(state, () => source.catalog(state.context), active);
  return (
    <NavigationStack<Route> active={active} initialRoutes={[{ page: "browse" }]}>
      {(route, navigation) => {
        const props = { source, state, navigation, tables: catalog.value ?? [] };
        switch (route.page) {
          case "edit":
            return (
              <CharacterEditor
                person={route.person}
                active={navigation.current}
                onBack={navigation.pop}
                onSave={(changes) =>
                  source.saveCharacter(route.scope, route.hostChatId, route.person.id, changes)
                }
              />
            );
          case "summary":
            return <StorySummaryPage {...props} />;
          case "detail":
            return <RecordDetail {...props} route={route} />;
          case "browse":
            return <DataBrowser {...props} route={route} catalog={catalog} onHome={onHome} />;
        }
      }}
    </NavigationStack>
  );
}

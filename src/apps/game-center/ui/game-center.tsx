import { AgentSettings } from "../../../frontend/games/agent-settings.tsx";
import { useState, useSyncExternalStore } from "react";
import { NavBar, NavigationStack, Page, TabBar } from "../../../frontend/foundation/foundation.tsx";
import { appCatalog, type AppId } from "../../../core/launcher/catalog.ts";
import { AppIcon } from "../../../frontend/system/app-icon.tsx";
import type {
  GameModelPreference,
  HomeScreenSettings,
  ModelConnectionsReader,
} from "../../settings/public.ts";
import type { GameEntry } from "../public.ts";
import {
  AgentActivityButton,
  AgentHistoryPage,
  AgentPage,
} from "../../../frontend/agent/agent-history.tsx";
import { GameSettings } from "./settings.tsx";

const tabs = [
  {
    name: "游戏",
    icon: (
      <svg viewBox="0 0 24 24">
        <path d="M8 5h8q4 0 5 6l1 6q-1 5-5-1H7q-4 6-5 1l1-6q1-6 5-6Z" />
        <path
          className="ios-tab-icon-detail"
          stroke="currentColor"
          d="M6 11h4M8 9v4m7-1h.2M18 10h.2"
        />
      </svg>
    ),
  },
  {
    name: "设置",
    icon: (
      <svg viewBox="0 0 24 24">
        <path d="M3 7h4m6 0h8M3 17h8m6 0h4" />
        <circle cx="10" cy="7" r="3" />
        <circle cx="14" cy="17" r="3" />
      </svg>
    ),
  },
] as const;
type Tab = (typeof tabs)[number]["name"];
type Route = "main" | "activity" | "history";

interface Props {
  entries: readonly GameEntry[];
  active: boolean;
  homeScreen: HomeScreenSettings;
  connections: ModelConnectionsReader;
  preferences: GameModelPreference;
  onHome: () => void;
  onOpen: (app: AppId) => void;
}

export function GameCenterApp(props: Props) {
  const { active, entries, preferences, homeScreen, onOpen, onHome } = props;
  const [entry, setEntry] = useState(entries[0]!);
  const [tab, setTab] = useState<Tab>("游戏");
  const [error, setError] = useState("");
  const layout = useSyncExternalStore(homeScreen.subscribe, homeScreen.getSnapshot);
  const installed = [...layout.grid, ...layout.dock].includes(entry.id);

  function launch() {
    try {
      if (!installed) {
        homeScreen.install(entry.id);
      }
      setError("");
      entry.launch();
      onOpen(entry.id);
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  return (
    <NavigationStack<Route> active={active} initialRoutes={["main"]}>
      {(route, nav) => {
        if (route === "activity") {
          return (
            <AgentPage
              activity={entry.activity}
              active={nav.current}
              onBack={nav.pop}
              onHistory={() => nav.push("history")}
            >
              <AgentSettings preferences={preferences} />
            </AgentPage>
          );
        }
        if (route === "history") {
          return (
            <AgentHistoryPage activity={entry.activity} active={nav.current} onBack={nav.pop} />
          );
        }
        return (
          <Page
            className="gc"
            navBar={
              <NavBar
                title={tab === "游戏" ? "Game Center" : tab}
                back={{ label: "主屏", onClick: onHome }}
                right={
                  <AgentActivityButton
                    onClick={() => {
                      entry.open();
                      nav.push("activity");
                    }}
                  />
                }
              />
            }
            footer={<TabBar<Tab> label="游戏中心" items={tabs} value={tab} onSelect={setTab} />}
          >
            <div className="gc-content" key={tab}>
              {error && <p role="alert">{error}</p>}
              {tab !== "设置" && entries.length > 1 && (
                <select
                  aria-label="选择游戏"
                  value={entry.id}
                  onChange={(e) => setEntry(entries.find((game) => game.id === e.target.value)!)}
                >
                  {entries.map((game) => (
                    <option key={game.id} value={game.id}>
                      {appCatalog[game.id].name}
                    </option>
                  ))}
                </select>
              )}
              {tab === "设置" ? (
                <GameSettings {...props} />
              ) : (
                <>
                  <h2>游戏库</h2>
                  <button type="button" className="gc-launch" onClick={launch}>
                    <AppIcon app={entry.id} />
                    <span>
                      <strong>{appCatalog[entry.id].name}</strong>
                      <small>{appCatalog[entry.id].description}</small>
                    </span>
                    <b>{installed ? "打开" : "获取并打开"}</b>
                  </button>
                </>
              )}
            </div>
          </Page>
        );
      }}
    </NavigationStack>
  );
}

import { AgentSettings } from "../../../frontend/games/agent-settings.tsx";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import {
  NavigationStack,
  AppPage,
  GroupedList,
  ListCell,
} from "../../../frontend/foundation/foundation.tsx";
import { appCatalog, type AppId } from "../../../core/launcher/catalog.ts";
import { AppIcon } from "../../../frontend/system/app-icon.tsx";
import type {
  GameModelPreference,
  HomeScreenSettings,
  ModelConnectionsReader,
} from "../../settings/public.ts";
import type { GameEntry } from "../public.ts";
import { AgentHistoryPage, AgentPage } from "../../../frontend/agent/agent-history.tsx";
import { GameSettings } from "./settings.tsx";

/** 多人游戏在自己的页面选择座位，游戏中心不读取各玩家的私有会话。 */
export type LibraryEntry =
  | GameEntry
  | (Omit<GameEntry, "activity"> & {
      renderAgents(active: boolean, onBack: () => void): ReactNode;
    });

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
type Route =
  | "main"
  | "agents"
  | { page: "activity"; game: LibraryEntry }
  | { page: "history"; game: GameEntry };

interface Props {
  entries: readonly LibraryEntry[];
  active: boolean;
  homeScreen: HomeScreenSettings;
  connections: ModelConnectionsReader;
  preferences: GameModelPreference;
  onHome: () => void;
  onOpen: (app: AppId) => void;
}

export function GameCenterApp(props: Props) {
  const { active, entries, preferences, homeScreen, onOpen, onHome } = props;
  const [tab, setTab] = useState<Tab>("游戏");
  const [error, setError] = useState("");
  const layout = useSyncExternalStore(homeScreen.subscribe, homeScreen.getInstalled);
  const installed = new Set(layout);

  function launch(entry: LibraryEntry) {
    try {
      if (!installed.has(entry.id)) {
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
        if (route === "agents") {
          return (
            <AppPage
              className="agent-overview"
              title="Agent"
              back={{ label: "返回", onClick: nav.pop }}
            >
              <div className="game-settings">
                <GroupedList title="游戏记录">
                  {entries.map((game) => (
                    <ListCell
                      key={game.id}
                      title={appCatalog[game.id].name}
                      onClick={() => {
                        game.open();
                        nav.push({ page: "activity", game });
                      }}
                    />
                  ))}
                </GroupedList>
                <AgentSettings preferences={preferences} />
              </div>
            </AppPage>
          );
        }
        if (route !== "main") {
          if (route.page === "history") {
            return (
              <AgentHistoryPage
                activity={route.game.activity}
                active={nav.current}
                onBack={nav.pop}
              />
            );
          }
          const { game } = route;
          if ("renderAgents" in game) {
            return game.renderAgents(nav.current, nav.pop);
          }
          return (
            <AgentPage
              activity={game.activity}
              active={nav.current}
              onBack={nav.pop}
              onHistory={() => nav.push({ page: "history", game })}
            >
              <AgentSettings preferences={preferences} />
            </AgentPage>
          );
        }
        return (
          <AppPage<Tab>
            className="gc"
            title={tab === "游戏" ? "Game Center" : tab}
            back={{ label: "主屏", onClick: onHome }}
            actions={{
              label: "游戏操作",
              items: [
                {
                  label: "Agent 记录",
                  icon: "activity",
                  navIcon: true,
                  onClick: () => nav.push("agents"),
                },
              ],
            }}
            tabs={{
              appName: "Game Center",
              label: "游戏中心",
              items: tabs,
              value: tab,
              onSelect: setTab,
            }}
          >
            <div className="gc-content" key={tab}>
              {error && <p role="alert">{error}</p>}
              {tab === "设置" ? (
                <GameSettings {...props} />
              ) : (
                <>
                  <h2>游戏库</h2>
                  {entries.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      className="gc-launch"
                      data-list-item
                      data-pressable
                      onClick={() => launch(entry)}
                    >
                      <AppIcon app={entry.id} />
                      <span>
                        <strong>{appCatalog[entry.id].name}</strong>
                        <small>{appCatalog[entry.id].description}</small>
                      </span>
                      <b>{installed.has(entry.id) ? "打开" : "获取并打开"}</b>
                    </button>
                  ))}
                </>
              )}
            </div>
          </AppPage>
        );
      }}
    </NavigationStack>
  );
}

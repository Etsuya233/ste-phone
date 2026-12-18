import { useEffect, useState, useSyncExternalStore } from "react";
import {
  Button,
  NavBar,
  NavigationStack,
  Page,
  TabBar,
} from "../../../frontend/foundation/foundation.tsx";
import { appCatalog, type AppId } from "../../../core/launcher/catalog.ts";
import { AppIcon } from "../../../frontend/system/app-icon.tsx";
import type {
  GameModelPreference,
  HomeScreenSettings,
  ModelConnectionsReader,
} from "../../settings/public.ts";
import type { GameEntry, GameOverview, MatchSummary } from "../../game-sdk/public.ts";
import { GameActivityButton, GameActivityHistory } from "../../../frontend/games/game-activity.tsx";
import { GameSettings } from "./settings.tsx";
import { Scoreboard, Rankings, MatchList } from "./scores.tsx";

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
    name: "战绩",
    icon: (
      <svg viewBox="0 0 24 24">
        <path d="M4 20V10h4v10zm6 0V4h4v16zm6 0v-7h4v7z" />
      </svg>
    ),
  },
  {
    name: "排行榜",
    icon: (
      <svg viewBox="0 0 24 24">
        <path d="M6 4h12v5a6 6 0 0 1-12 0Zm6 11v5m-4 0h8M6 6H2q0 6 5 6m11-6h4q0 6-5 6" />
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
type Route = "main" | "activity";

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
  const state = useSyncExternalStore(entry.subscribe, entry.getSnapshot);
  const layout = useSyncExternalStore(homeScreen.subscribe, homeScreen.getSnapshot);
  const limit = useSyncExternalStore(preferences.subscribe, preferences.getRequestLimit);
  const installed = [...layout.grid, ...layout.dock].includes(entry.id);
  useEffect(() => {
    if (active) {
      entry.open();
    }
  }, [active, entry]);

  function launch(match?: MatchSummary) {
    try {
      if (!installed) {
        homeScreen.install(entry.id);
      }
      setError("");
      entry.launch(match?.id);
      onOpen(entry.id);
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  return (
    <NavigationStack<Route> active={active} initialRoutes={["main"]} key={state.scopeKey}>
      {(route, nav) =>
        route === "activity" ? (
          <GameActivityHistory
            runs={state.activity}
            active={nav.current}
            onBack={nav.pop}
            limit={limit}
            onSave={(value) => preferences.setRequestLimit(value)}
          />
        ) : (
          <Page
            className="gc"
            navBar={
              <NavBar
                title={tab === "游戏" ? "Game Center" : tab}
                back={{ label: "主屏", onClick: onHome }}
                right={<GameActivityButton onClick={() => nav.push("activity")} />}
              />
            }
            footer={<TabBar<Tab> label="游戏中心" items={tabs} value={tab} onSelect={setTab} />}
          >
            <div className="gc-content" key={tab}>
              {error && <p role="alert">{error}</p>}
              {tab === "设置" ? (
                <GameSettings {...props} limit={limit} />
              ) : (
                <>
                  {entries.length > 1 && (
                    <select
                      aria-label="选择游戏"
                      value={entry.id}
                      onChange={(e) =>
                        setEntry(entries.find((game) => game.id === e.target.value)!)
                      }
                    >
                      {entries.map((game) => (
                        <option key={game.id} value={game.id}>
                          {appCatalog[game.id].name}
                        </option>
                      ))}
                    </select>
                  )}
                  {state.error && <p role="alert">{state.error}</p>}
                  {state.loading ? (
                    <p role="status">正在读取战绩…</p>
                  ) : tab === "游戏" ? (
                    <Library
                      state={state}
                      app={entry.id}
                      installed={installed}
                      launch={launch}
                      showAll={() => setTab("战绩")}
                    />
                  ) : tab === "排行榜" ? (
                    <Rankings matches={state.matches} name={appCatalog[entry.id].name} />
                  ) : (
                    <MatchList
                      matches={state.matches}
                      launch={launch}
                      name={appCatalog[entry.id].name}
                      installed={installed}
                    />
                  )}
                </>
              )}
            </div>
          </Page>
        )
      }
    </NavigationStack>
  );
}

function Library({
  state,
  app,
  installed,
  launch,
  showAll,
}: {
  state: GameOverview;
  app: AppId;
  installed: boolean;
  launch: (match?: MatchSummary) => void;
  showAll: () => void;
}) {
  const current = state.matches.find((match) => !match.result);
  const name = appCatalog[app].name;
  return (
    <>
      <Scoreboard matches={state.matches} />
      <h2>{current ? "继续游戏" : "游戏库"}</h2>
      <button type="button" className="gc-launch" onClick={() => launch(current)}>
        <AppIcon app={app} />
        <span>
          <strong>{name}</strong>
          <small>
            {current ? current.opponent.name + " · " + current.detail : appCatalog[app].description}
          </small>
        </span>
        <b>{!installed ? "获取并打开" : current ? "继续" : "打开"}</b>
      </button>
      <div className="gc-heading">
        <h2>最近战绩</h2>
        {state.matches.some((m) => m.result) && <Button onClick={showAll}>全部</Button>}
      </div>
      <MatchList matches={state.matches} name={name} launch={launch} installed={installed} recent />
    </>
  );
}

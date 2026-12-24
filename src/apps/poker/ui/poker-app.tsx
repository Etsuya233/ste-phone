import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { NavigationStack } from "../../../frontend/foundation/foundation.tsx";
import { PokerAgentPage } from "./poker-agent-page.tsx";
import type { PokerService } from "../game-service.ts";
import type { PokerSnapshot, Rules } from "../domain.ts";
import { loadSavedRules, saveRules } from "../lobby-storage.ts";
import { Lobby } from "./lobby.tsx";
import { RulesPage } from "./rules-page.tsx";
import { PokerTable } from "./poker-table.tsx";

interface PokerProps {
  service: PokerService;
  active: boolean;
  onHome: () => void;
  onTableChange: (atTable: boolean) => void;
}
export function PokerApp(props: PokerProps) {
  const { service } = props;
  const state = useSyncExternalStore(service.subscribe, service.getSnapshot);
  useEffect(() => {
    service.open();
  }, [service]);
  return <PokerSession key={state.launchKey} {...props} state={state} />;
}

type Route = "lobby" | "rules" | "table" | "agent";

function PokerSession({
  service,
  active,
  onHome,
  onTableChange,
  state,
}: PokerProps & { state: PokerSnapshot }) {
  const [rules, setRules] = useState<Rules>(() => state.game?.table.rules ?? loadSavedRules());

  function updateRules(next: Rules) {
    setRules(next);
    saveRules(next);
  }

  return (
    <NavigationStack<Route>
      active={active}
      initialRoutes={state.game ? ["lobby", "table"] : ["lobby"]}
    >
      {(route, navigation) => {
        const openAgent = () => navigation.push("agent");
        switch (route) {
          case "lobby":
            return (
              <Lobby
                service={service}
                state={state}
                rules={rules}
                onRulesChange={updateRules}
                active={navigation.current}
                onHome={onHome}
                onAgent={openAgent}
                onTable={() => navigation.push("table")}
                onRules={() => navigation.push("rules")}
              />
            );
          case "rules":
            return <RulesPage rules={rules} onChange={updateRules} onBack={navigation.pop} />;
          case "table":
            return (
              state.game && (
                <TableRoute
                  service={service}
                  current={navigation.current}
                  active={active}
                  onTableChange={onTableChange}
                >
                  <PokerTable
                    key={state.game.id}
                    service={service}
                    game={state.game}
                    state={state}
                    active={navigation.current}
                    onBack={navigation.pop}
                    onAgent={openAgent}
                  />
                </TableRoute>
              )
            );
          case "agent":
            return (
              <PokerAgentPage
                service={service}
                active={navigation.current}
                onBack={navigation.pop}
              />
            );
        }
      }}
    </NavigationStack>
  );
}

// 调试页保留下面的牌桌。仅跟随 App 的交互状态切换全屏，调试时不中断这一桌。
function TableRoute({
  service,
  current,
  active,
  onTableChange,
  children,
}: Pick<PokerProps, "active" | "onTableChange" | "service"> & {
  current: boolean;
  children: React.ReactNode;
}) {
  useLayoutEffect(() => {
    if (!current) {
      return;
    }
    const update = () => service.setTableVisible(!document.hidden);
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      document.removeEventListener("visibilitychange", update);
      service.setTableVisible(false);
    };
  }, [current, service]);

  useLayoutEffect(() => {
    if (active) {
      onTableChange(true);
      return () => {
        onTableChange(false);
      };
    }
  }, [active, onTableChange]);
  return children;
}

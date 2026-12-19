import { useState, useSyncExternalStore } from "react";
import { AgentHistoryPage } from "../../../frontend/agent/agent-history.tsx";
import { AgentSettings } from "../../../frontend/games/agent-settings.tsx";
import {
  Alert,
  Button,
  GroupedList,
  ListCell,
  NavBar,
  NavigationStack,
  Page,
} from "../../../frontend/foundation/foundation.tsx";
import type { PokerService } from "../game-service.ts";
import type { PokerSnapshot, SeatStatus } from "../domain.ts";

interface Props {
  service: PokerService;
  active: boolean;
  onBack: () => void;
}

export function PokerAgentPage({ service, active, onBack }: Props) {
  const state = useSyncExternalStore(service.subscribe, service.getSnapshot);
  const { game } = state;
  // 导航和查看许可只属于这一局。游戏中心的页面可能比扑克 App 留存得更久。
  return (
    <div className="poker-agents">
      <NavigationStack<number | "seats">
        key={game?.id ?? "empty"}
        initialRoutes={["seats"]}
        active={active}
      >
        {(seat, nav) =>
          seat === "seats" || !game ? (
            <Seats
              service={service}
              active={nav.current}
              state={state}
              onBack={onBack}
              inspect={nav.push}
            />
          ) : (
            <AgentHistoryPage
              activity={service.activityFor(seat)}
              active={nav.current}
              title={`${seat + 1} · ${game.players[seat]!.name}`}
              failure={state.seats[seat]?.error}
              queuedLabel={game.mode === "finished" ? "结算时未送达" : undefined}
              onBack={nav.pop}
            />
          )
        }
      </NavigationStack>
    </div>
  );
}

const phases = { idle: "空闲", thinking: "生成中", paused: "已停止", failed: "请求失败" };

function SeatRow({
  service,
  seat,
  status,
  inspect,
}: {
  service: PokerService;
  seat: number;
  status: SeatStatus;
  inspect: () => void;
}) {
  const game = service.getSnapshot().game!;
  const activity = service.activityFor(seat);
  const agent = activity.getSnapshot();
  // 当前页只看数量，无需把其他席的消息复制到公开状态中。
  const queued = useSyncExternalStore(
    (notify) => agent?.subscribe(() => notify()) ?? (() => {}),
    () => agent?.peekQueuedMessages().length ?? 0,
  );
  const stopped = status.phase === "paused" || status.phase === "failed";
  const mine = game.table.turn === seat;
  const finished = game.mode === "finished";
  const phase = finished ? "已结束" : phases[status.phase];
  return (
    <div className="poker-agent-row">
      <ListCell
        title={`${seat + 1} · ${game.players[seat]!.name}`}
        subtitle={`${mine ? "轮到出牌 · " : ""}${phase} · ${status.requests} 次请求 · ${queued} 条${finished ? "未送达" : "待送达"}`}
        onClick={inspect}
      />
      {!finished && (
        <Button onClick={() => (stopped ? service.retrySeat(seat) : service.stopSeat(seat))}>
          {status.phase === "failed" ? "重试" : stopped ? "继续" : "停止"}
        </Button>
      )}
    </div>
  );
}

function Seats({
  service,
  active,
  onBack,
  state,
  inspect,
}: Props & { state: PokerSnapshot; inspect: (seat: number) => void }) {
  const { game, seats } = state;
  const [confirm, setConfirm] = useState<number>();
  const paused = game?.mode === "paused";
  const inPlay = game && game.mode !== "finished";
  return (
    <>
      <Page
        className="agent-overview"
        inert={confirm !== undefined}
        navBar={
          <NavBar
            title="扑克 Agent"
            back={{ label: "返回", onClick: onBack }}
            right={
              inPlay && !paused ? (
                <Button onClick={() => service.pause()}>暂停整桌</Button>
              ) : undefined
            }
          />
        }
      >
        <div className="game-settings">
          <GroupedList
            title="本局对话"
            description={paused ? "牌桌已暂停。回牌桌继续后，已启用的座位才会生成。" : undefined}
          >
            {game ? (
              seats.map((status, seat) =>
                status ? (
                  <SeatRow
                    key={seat}
                    status={status}
                    seat={seat}
                    service={service}
                    inspect={() =>
                      game.human !== null && inPlay ? setConfirm(seat) : inspect(seat)
                    }
                  />
                ) : (
                  <ListCell
                    key={seat}
                    title={`${seat + 1} · ${game.players[seat]!.name}`}
                    value={game.table.turn === seat ? "你 · 轮到出牌" : "你"}
                  />
                ),
              )
            ) : (
              <ListCell title="当前没有对局" />
            )}
          </GroupedList>
          <AgentSettings preferences={service.preferences} />
        </div>
      </Page>
      {confirm !== undefined && game && (
        <Alert
          active={active}
          title="查看对手的记录？"
          onDismiss={() => setConfirm(undefined)}
          actions={[
            { label: "取消", onClick: () => setConfirm(undefined) },
            {
              label: "查看",
              onClick: () => {
                setConfirm(undefined);
                inspect(confirm);
              },
            },
          ]}
        >
          记录中包含{game.players[confirm]!.name}的手牌和私有信息，可能影响对局公平。
        </Alert>
      )}
    </>
  );
}

import type { Navigation } from "../../../frontend/foundation/navigation-stack.tsx";
import { Button } from "../../../frontend/foundation/foundation.tsx";
import type { GameService } from "../game-service.ts";
import type { Game } from "../game-records.ts";

export type GameRoute =
  | { page: "home" | "history" | "activity" }
  | { page: "review" | "clues"; id: string }
  | { page: "play"; id: string };
export interface GamePageProps {
  service: GameService;
  state: ReturnType<GameService["getSnapshot"]>;
  navigation: Navigation<GameRoute>;
}
export const outcome = {
  won: "你赢了",
  lost: "对方猜中了",
  resigned: "你认输了",
  partnerResigned: "对方认输了",
};

export function GameNotice({ state, service }: Pick<GamePageProps, "state" | "service">) {
  if (!state.error && !state.canRetry) {
    return null;
  }
  return (
    <div className="games-notice" role="status">
      <span>{state.error || "已暂停"}</span>
      {state.canRetry ? (
        <Button disabled={!state.models.selected} onClick={() => service.retry()}>
          {state.error ? "重试" : "继续"}
        </Button>
      ) : (
        state.error && <Button onClick={() => service.reload()}>重新加载</Button>
      )}
    </div>
  );
}

export function GameInfo({ game }: { game: Game }) {
  return (
    <div className="games-info">
      <strong>
        {game.player.name} · {game.partner.name}
      </strong>
      <span>
        {game.category} ·{" "}
        {new Date(game.createdAt).toLocaleString("zh-CN", {
          month: "numeric",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })}
      </span>
    </div>
  );
}

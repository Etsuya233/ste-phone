import type { Navigation } from "../../../frontend/foundation/navigation-stack.tsx";
import { Button } from "../../../frontend/foundation/foundation.tsx";
import type { MindReaderService } from "../game-service.ts";
import type { Game } from "../game-records.ts";

export type GameRoute =
  { page: "home" | "history" | "activity" } | { page: "review" | "clues" | "play"; id: string };
export interface GamePageProps {
  service: MindReaderService;
  state: ReturnType<MindReaderService["getSnapshot"]>;
  navigation: Navigation<GameRoute>;
}
export const outcome = {
  won: "你赢了",
  lost: "对方猜中了",
  resigned: "你认输了",
  partnerResigned: "对方认输了",
};

export function GameNotice({ state, service }: Pick<GamePageProps, "state" | "service">) {
  if (!state.error && !state.retry) {
    return null;
  }
  return (
    <div className="games-notice" role="status">
      <span>{state.error || "已暂停"}</span>
      {state.retry ? (
        <Button
          disabled={state.saving || (state.retry.kind === "model" && !state.models.selected)}
          onClick={() => service.retry()}
        >
          {state.error ? "重试" : "继续"}
        </Button>
      ) : (
        state.error && <Button onClick={() => service.reload()}>重新加载</Button>
      )}
    </div>
  );
}

export function GameInfo({ game }: { game: Game }) {
  const seconds =
    game.finishedAt === undefined ? null : Math.round((game.finishedAt - game.createdAt) / 1000);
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
        {seconds !== null &&
          seconds >= 0 &&
          " · 历时 " + Math.floor(seconds / 60) + " 分 " + (seconds % 60) + " 秒"}
      </span>
    </div>
  );
}

import type { Navigation } from "../../../frontend/foundation/navigation-stack.tsx";
import { Button } from "../../../frontend/foundation/foundation.tsx";
import type { MindReaderService } from "../game-service.ts";
import type { Game } from "../game-records.ts";

export type GameRoute = { page: "home" | "activity" | "history" | "settings" | "clues" | "play" };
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
export type Outcome = keyof typeof outcome;
export const resultLines: Record<Outcome, string> = {
  won: "猜测全部用尽，你的秘密守住了。",
  lost: "搭档看穿了你的心，秘密被猜中了。",
  resigned: "你收起了秘密，这一局到此为止。",
  partnerResigned: "搭档不再猜了，秘密留在你心里。",
};

export function GameNotice({ state, service }: Pick<GamePageProps, "state" | "service">) {
  if (state.storageError) {
    return (
      <div className="games-notice" role="alert">
        <span>{state.storageError}</span>
        <Button onClick={service.save}>重试保存</Button>
      </div>
    );
  }
  const retry = state.phase === "failed" || state.phase === "paused";
  if (!retry && !state.rosterError) {
    return null;
  }
  return (
    <div className="games-notice" role="status">
      <span>{state.error ?? state.rosterError ?? "已暂停"}</span>
      {retry ? (
        <Button disabled={!state.models.selected} onClick={() => service.retry()}>
          {state.phase === "failed" ? "重试" : "继续"}
        </Button>
      ) : (
        state.scope && <Button onClick={() => service.reload()}>重新加载</Button>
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

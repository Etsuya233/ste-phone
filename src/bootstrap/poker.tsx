import { useContext, useEffect } from "react";
import type { LibraryEntry } from "../apps/game-center/ui/game-center.tsx";
import type { GalleryPublic } from "../apps/gallery/public.ts";
import { PokerService } from "../apps/poker/game-service.ts";
import { AppFullscreen, type AppDefinition } from "../frontend/device/app-lifecycle.ts";
import { deferredApp } from "../frontend/device/deferred-app.tsx";
import { GalleryContext } from "../frontend/images/gallery-context.ts";

const Poker = deferredApp(
  "扑克",
  async () => (await import("../apps/poker/ui/poker-app.tsx")).PokerApp,
);
const Records = deferredApp("扑克记录", async () => {
  const { PokerAgentPage } = await import("../apps/poker/ui/poker-agent-page.tsx");
  return ({
    service,
    active,
    onHome,
  }: {
    service: PokerService;
    active: boolean;
    onHome: () => void;
  }) => <PokerAgentPage service={service} active={active} onBack={onHome} />;
});

function PokerWindow({
  service,
  active,
  onHome,
}: {
  service: PokerService;
  active: boolean;
  onHome: () => void;
}) {
  const fullscreen = useContext(AppFullscreen)!;
  useEffect(() => {
    const pauseWhenHidden = () => {
      if (document.hidden) {
        service.pause();
      }
    };
    document.addEventListener("visibilitychange", pauseWhenHidden);
    return () => {
      document.removeEventListener("visibilitychange", pauseWhenHidden);
      fullscreen(false);
    };
  }, [service, fullscreen]);
  return <Poker service={service} active={active} onHome={onHome} onTableChange={fullscreen} />;
}

/** 两个入口共享同一桌。仅查看游戏中心的记录不会挂载牌桌或恢复生成。 */
export function registerPoker(
  deps: ConstructorParameters<typeof PokerService>[0],
  gallery: GalleryPublic,
) {
  const service = new PokerService(deps);
  const app: AppDefinition = {
    render: ({ active, onHome }) => (
      <GalleryContext.Provider value={gallery}>
        <PokerWindow service={service} active={active} onHome={onHome} />
      </GalleryContext.Provider>
    ),
    quitWarning: () => (service.getSnapshot().game ? "退出将清除本局牌桌和对话" : undefined),
    onQuit: () => service.quit(),
  };
  const entry: LibraryEntry = {
    id: service.id,
    launch: () => service.launch(),
    open: () => service.open(),
    renderAgents: (active, onBack) => <Records service={service} active={active} onHome={onBack} />,
  };
  return { app, entry };
}

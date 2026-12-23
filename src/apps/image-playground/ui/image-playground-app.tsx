import { useEffect, useLayoutEffect, useRef } from "react";
import type { ImageHub, ImageRecord } from "../../../core/image-hub/public.ts";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
import { usePhoneFonts } from "../../../frontend/foundation/use-phone-fonts.ts";
import { NavigationStack } from "../../../frontend/foundation/navigation-stack.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
import { ImageDetail } from "../../../frontend/images/image-views.tsx";
import { PlaygroundCanvas } from "./playground-canvas.tsx";
import { PlaygroundComposer } from "./playground-composer.tsx";
import { PlaygroundRecents } from "./playground-recents.tsx";
import { usePlayground } from "./use-playground.ts";

type PlaygroundRoute = { page: "create" } | { page: "detail"; image: ImageRecord };

export function ImagePlaygroundApp({
  active,
  hub,
  onRecent,
  onHome,
  onOpen,
}: {
  active: boolean;
  hub: ImageHub;
  onRecent: (images: readonly ImageRecord[]) => void;
  onHome: () => void;
  onOpen: (app: "gallery") => void;
}) {
  usePhoneFonts("paper");
  return (
    <NavigationStack<PlaygroundRoute> active={active} initialRoutes={[{ page: "create" }]}>
      {(route, navigation) => (
        <div className="image-playground">
          {route.page === "create" ? (
            <PlaygroundPage
              hub={hub}
              onRecent={onRecent}
              active={active}
              onHome={onHome}
              onOpenGallery={() => onOpen("gallery")}
              onOpen={(image) => navigation.push({ page: "detail", image })}
            />
          ) : (
            <ImageDetail image={route.image} backLabel="图乐园" onBack={navigation.pop} />
          )}
        </div>
      )}
    </NavigationStack>
  );
}

function PlaygroundPage({
  hub,
  onRecent,
  active,
  onHome,
  onOpenGallery,
  onOpen,
}: {
  hub: ImageHub;
  onRecent: (images: readonly ImageRecord[]) => void;
  active: boolean;
  onHome: () => void;
  onOpenGallery: () => void;
  onOpen: (image: ImageRecord) => void;
}) {
  const { prompt, setPrompt, generation, recents, submit, drawAgain, reloadRecents } =
    usePlayground(hub, active);
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (recents.status === "ready") {
      onRecent(recents.images);
    }
  }, [recents, onRecent]);
  useLayoutEffect(() => {
    // 从最近作品处发起生成时，将画布带回视口。
    if (generation.status !== "idle") {
      stage.current!.closest(".ios-page-content")!.scrollTop = 0;
    }
  }, [generation]);
  return (
    <Page
      className="image-page playground-page"
      navBar={<NavBar title="图乐园" back={{ label: "主屏幕", onClick: onHome }} />}
      footer={
        <PlaygroundComposer
          value={prompt}
          generating={generation.status === "generating"}
          onChange={setPrompt}
          onSubmit={submit}
        />
      }
    >
      <div className="playground-stage" ref={stage}>
        <PlaygroundCanvas
          generation={generation}
          recent={recents.images[0] ?? null}
          onOpen={onOpen}
          onRepeat={drawAgain}
        />
      </div>
      <PlaygroundRecents
        recents={recents}
        onOpen={onOpen}
        onOpenGallery={onOpenGallery}
        onRefresh={() => void reloadRecents(true)}
      />
    </Page>
  );
}

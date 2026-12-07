import { useId, useLayoutEffect, useSyncExternalStore } from "react";
import type { ReadAloudController } from "../core/speech/read-aloud.ts";

export function usePageReadAloud(
  controller: ReadAloudController,
  active: boolean,
  pageKey: string,
) {
  const pageId = useId();
  const prefix = JSON.stringify([pageId, pageKey]) + ":";
  const snapshot = useSyncExternalStore(controller.subscribe, () => {
    const current = controller.getSnapshot();
    return current.status !== "idle" && current.owner.startsWith(prefix) ? current : undefined;
  });

  useLayoutEffect(() => {
    if (!active) {
      return;
    }
    return () => {
      // 导航栈保留隐藏页。清理时仅停止这一页发起的任务。
      const current = controller.getSnapshot();
      if (current.status !== "idle" && current.owner.startsWith(prefix)) {
        controller.stop(current.owner);
      }
    };
  }, [active, controller, prefix]);

  return {
    snapshot,
    itemId: snapshot?.owner.slice(prefix.length),
    start: (itemId: string, text: string, contentId: string) =>
      controller.start(prefix + itemId, text, contentId),
  };
}

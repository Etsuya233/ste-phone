import { useLayoutEffect, useRef, useState } from "react";

type Destination = { kind: "section" } | { kind: "sent"; id: string } | { kind: "generated" };

/** 页面保留在导航栈里，只处理一次明确的定位请求，返回大图或解锁不重置滚动位置。 */
export function useRevealComments(active: boolean, showComments = false) {
  const commentsRef = useRef<HTMLElement>(null);
  const [target, setTarget] = useState<Destination | null>(
    showComments ? { kind: "section" } : null,
  );
  const [generated, setGenerated] = useState<readonly string[]>([]);

  useLayoutEffect(() => {
    const section = commentsRef.current;
    if (!active || !target || !section) {
      return;
    }
    setTarget(null);
    const row = commentTarget(section, target);
    if (!row) {
      return;
    }
    // 仅移动 Phone 内的滚动层，避免把外层 ST 对话一起滚走。
    const scroller = section.closest<HTMLElement>(".ios-page-content")!;
    const top =
      scroller.getBoundingClientRect().top +
      parseFloat(getComputedStyle(scroller).scrollPaddingTop);
    const offset = row.getBoundingClientRect().top - top;
    const animate =
      target.kind !== "section" && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    scroller.scrollBy({ top: offset - 8, behavior: animate ? "smooth" : "instant" });
    if (animate) {
      row.animate([{ backgroundColor: "#07c16024" }, { backgroundColor: "transparent" }], {
        duration: 1600,
        easing: "ease-in",
      });
    }
  }, [active, target]);

  return {
    commentsRef,
    generated,
    sent(id: string) {
      setGenerated([]);
      setTarget({ kind: "sent", id });
    },
    interacted(ids: readonly string[]) {
      setGenerated(ids);
      setTarget(ids.length ? { kind: "generated" } : null);
    },
  };
}

function commentTarget(section: HTMLElement, target: Destination) {
  if (target.kind === "section") {
    return section;
  }
  if (target.kind === "sent") {
    return section.querySelector<HTMLElement>(`[data-comment-id="${CSS.escape(target.id)}"]`);
  }
  return section.querySelector<HTMLElement>(".wechat-moment-new-comments");
}

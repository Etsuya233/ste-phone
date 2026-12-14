import {
  defaultRangeExtractor,
  observeElementOffset,
  useVirtualizer,
  type Virtualizer,
} from "@tanstack/react-virtual";
import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import type { WechatTimelineRow } from "./wechat-timeline.ts";

const END_THRESHOLD = 60;

export function useWechatTimelineWindow(
  timeline: RefObject<HTMLDivElement | null>,
  rows: readonly WechatTimelineRow[],
  active: boolean,
  focusIndex: number,
) {
  const initiallyScrolled = useRef(false);
  useLayoutEffect(() => {
    const list = timeline.current!;
    // WebKit 从列表留白开始拖动时会选中多行，下一次侧滑就变成拖拽选区。气泡内仍可正常选字。
    const preventGutterSelection = (event: Event) => {
      if (event.target === list) {
        event.preventDefault();
      }
    };
    list.addEventListener("selectstart", preventGutterSelection);
    return () => list.removeEventListener("selectstart", preventGutterSelection);
  }, [timeline]);
  const getItemKey = useCallback((index: number) => rows[index]!.key, [rows]);
  const rangeExtractor = useCallback(
    (range: Parameters<typeof defaultRangeExtractor>[0]) => {
      const visible = defaultRangeExtractor(range);
      // A new barrier can be inserted at the first message from anywhere in the chat.
      if (focusIndex >= 0 && !visible.includes(focusIndex)) {
        visible.push(focusIndex);
        visible.sort((first, second) => first - second);
      }
      return visible;
    },
    [focusIndex],
  );
  const virtualizer = useVirtualizer<HTMLElement, HTMLDivElement>({
    count: rows.length,
    getScrollElement: () => timeline.current?.closest<HTMLElement>(".ios-page-content") ?? null,
    estimateSize: (index) => estimateRowHeight(rows[index]!),
    getItemKey,
    anchorTo: "end",
    followOnAppend: "instant",
    scrollEndThreshold: END_THRESHOLD,
    paddingStart: 16,
    paddingEnd: 4,
    overscan: 10,
    observeElementRect: observeChatViewport,
    observeElementOffset: observeChatOffset,
    // NavigationStack keeps the page mounted but hidden behind image and payment details.
    useCachedMeasurements: !active,
    rangeExtractor,
  });
  useLayoutEffect(() => {
    if (active && rows.length > 0 && !initiallyScrolled.current) {
      initiallyScrolled.current = true;
      virtualizer.scrollToEnd();
    }
  }, [active, rows.length, virtualizer]);
  return virtualizer;
}

function estimateRowHeight(row: WechatTimelineRow): number {
  if (row.type === "barrier") {
    return 60;
  }
  const { content, recalled } = row.message;
  let bubble = 52;
  if (content.type === "image") {
    bubble = content.image ? 190 : 80;
  } else if (content.type === "redPacket" || content.type === "transfer") {
    bubble = 88;
  } else if (content.type === "text" && content.text.startsWith("[[sticker:")) {
    bubble = 126;
  }
  return bubble + (row.showTime ? 32 : 0) + (recalled ? 34 : 0);
}

function observeChatViewport(
  instance: Virtualizer<HTMLElement, HTMLDivElement>,
  updateRect: (rect: { width: number; height: number }) => void,
) {
  const scroller = instance.scrollElement!;
  const report = ({ width, height }: { width: number; height: number }) => {
    // Page uses padding for the fixed bars. The content box is the actual visible message area.
    if (width <= 0 || height <= 0) {
      return;
    }
    const previousHeight = instance.scrollRect?.height ?? height;
    const shrink = Math.max(0, previousHeight - height);
    const wasAtEnd = shrink > 0 && instance.getDistanceFromEnd() <= END_THRESHOLD + shrink;
    updateRect({ width, height });
    if (wasAtEnd) {
      instance.scrollToEnd();
    }
  };
  const style = getComputedStyle(scroller);
  report({
    width: scroller.clientWidth,
    height: scroller.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
  });
  const observer = new ResizeObserver(([entry]) => report(entry!.contentRect));
  observer.observe(scroller);
  return () => observer.disconnect();
}

function observeChatOffset(
  instance: Virtualizer<HTMLElement, HTMLDivElement>,
  updateOffset: (offset: number, isScrolling: boolean) => void,
) {
  const scroller = instance.scrollElement!;
  const stop = observeElementOffset(instance, (offset, isScrolling) => {
    if (scroller.clientHeight > 0) {
      updateOffset(offset, isScrolling);
    }
  });
  // Some browsers temporarily report zero while the retained page is hidden and
  // restore its DOM scroll offset without emitting another event when it returns.
  const observer = new ResizeObserver(([entry]) => {
    if (entry!.contentRect.height > 0 && scroller.scrollTop !== instance.scrollOffset) {
      updateOffset(scroller.scrollTop, false);
    }
  });
  observer.observe(scroller);
  return () => {
    stop?.();
    observer.disconnect();
  };
}

import { SwipeMotion } from "../system/swipe-motion.ts";
import { shouldReturn } from "./back-swipe.ts";
import { canSwipePage, observePageSwipe } from "./page-swipe.ts";

interface PivotGesture {
  drag(dx: number): void;
  finish(step: number): void;
}

// Wait for horizontal intent before taking capture from a row or tab. A completed
// drag targets the page, so the release cannot also activate the original button.
function trackPivot(page: HTMLElement, start: PointerEvent, gesture: PivotGesture) {
  const controller = new AbortController();
  const { signal } = controller;
  const width = page.clientWidth;
  const scale = page.getBoundingClientRect().width / width;
  const motion = new SwipeMotion({ x: 0, y: 0, time: start.timeStamp });
  let dragging = false;
  function stop() {
    controller.abort();
    if (page.hasPointerCapture(start.pointerId)) {
      page.releasePointerCapture(start.pointerId);
    }
  }
  function cancel() {
    stop();
    if (dragging) {
      gesture.finish(0);
    }
  }
  function sample(event: PointerEvent) {
    if (event.pointerId !== start.pointerId) {
      return;
    }
    const x = (event.clientX - start.clientX) / scale;
    const y = (event.clientY - start.clientY) / scale;
    const point = { x, y, time: event.timeStamp };
    if (event.type === "pointerup") {
      stop();
      if (dragging) {
        const velocity = motion.release(point, "horizontal") * Math.sign(x);
        gesture.finish(shouldReturn(Math.abs(x), width, velocity) ? -Math.sign(x) : 0);
      }
      return;
    }
    motion.record(point);
    if (!dragging) {
      if (Math.hypot(x, y) < 7) {
        return;
      }
      if (Math.abs(x) < Math.abs(y) * 1.2) {
        return cancel();
      }
      page.setPointerCapture(start.pointerId);
      dragging = true;
    }
    gesture.drag(x);
  }
  observePageSwipe(page, signal, sample, sample, cancel);
  return stop;
}

export function bindPivotSwipe(page: HTMLElement, gesture: PivotGesture) {
  let stop: (() => void) | undefined;
  const start = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) {
      return;
    }
    const target = event.target;
    if (
      target.closest(".ios-footer, .ios-nav") ||
      !canSwipePage(target, page) ||
      !document.getSelection()?.isCollapsed
    ) {
      return;
    }
    stop = trackPivot(page, event, gesture);
  };
  page.addEventListener("pointerdown", start);
  return () => {
    stop?.();
    page.removeEventListener("pointerdown", start);
  };
}

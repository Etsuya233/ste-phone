import { useLayoutEffect } from "react";
import type { RefObject } from "react";
import { SwipeMotion } from "../system/swipe-motion.ts";
import { shouldReturn } from "./back-swipe.ts";

interface SwipeOptions {
  element: RefObject<HTMLDivElement | null>;
  entryId: number;
  enabled: boolean;
  motionEnabled: boolean;
  setMotion: (motion: "drag" | "reset") => void;
}

const editor =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]';

function availableBack(stack: HTMLElement) {
  const app = stack.closest(".app-content")!;
  const root = stack.getRootNode() as ShadowRoot;
  if (
    !document.getSelection()?.isCollapsed ||
    root.activeElement?.matches(":read-write") ||
    app.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], dialog[open]')
  ) {
    return null;
  }
  const button = stack.querySelector<HTMLButtonElement>(
    ":scope > .navigation-entry--current .ios-nav-back:enabled",
  );
  return button && !button.closest("[hidden], [inert]") && button.getClientRects().length
    ? button
    : null;
}

function ownsSwipe(target: Element, stack: HTMLElement) {
  // Nested settings stacks delegate their root page to the nearest stack with history.
  if (
    target.closest(".navigation-stack:has(> .navigation-entry--beneath)") !== stack ||
    target.closest(editor + ', [role="slider"], [draggable="true"], iframe, canvas, .ol-viewport')
  ) {
    return false;
  }
  for (let node: Element | null = target; node && node !== stack; node = node.parentElement) {
    if (
      node.scrollWidth > node.clientWidth &&
      /auto|scroll/.test(getComputedStyle(node).overflowX)
    ) {
      return false;
    }
  }
  return true;
}

function trackSwipe(
  stack: HTMLElement,
  start: PointerEvent,
  options: SwipeOptions,
  controller: AbortController,
  edge: boolean,
) {
  const { signal } = controller;
  const width = stack.clientWidth;
  const scale = stack.getBoundingClientRect().width / width;
  const point = (event: PointerEvent) => ({
    x: (event.clientX - start.clientX) / scale,
    y: (event.clientY - start.clientY) / scale,
    time: event.timeStamp,
  });
  const motion = new SwipeMotion(point(start));
  let dragging = false;
  let frame: number | null = null;
  let progress = 0;
  let initial = 0;
  const paint = () => {
    frame = null;
    stack.style.setProperty("--back-progress", String(progress));
  };
  signal.addEventListener("abort", () => {
    if (frame !== null) {
      cancelAnimationFrame(frame);
    }
    if (stack.hasPointerCapture(start.pointerId)) {
      stack.releasePointerCapture(start.pointerId);
    }
  });
  const cancel = () => {
    controller.abort();
    if (dragging && options.motionEnabled) {
      options.setMotion("reset");
    }
  };
  const move = (event: PointerEvent) => {
    if (event.pointerId !== start.pointerId) {
      return;
    }
    const sample = point(event);
    motion.record(sample);
    if (!dragging) {
      if (Math.hypot(sample.x, sample.y) < 5) {
        return;
      }
      const vertical = Math.abs(sample.y);
      if (sample.x < 0 || vertical > sample.x * 1.3) {
        return cancel();
      }
      // Give a diagonal start a few more samples before yielding to vertical scrolling.
      if (sample.x < vertical * (edge ? 0.9 : 1.15)) {
        if (vertical >= 12) {
          cancel();
        }
        return;
      }
      if (!availableBack(stack)) {
        return cancel();
      }
      if (stack.classList.contains("navigation-stack--reset") && options.motionEnabled) {
        const top = stack.querySelector<HTMLElement>(":scope > .navigation-entry--current")!;
        initial = new DOMMatrixReadOnly(getComputedStyle(top).transform).m41 / width;
        stack.style.setProperty("--back-progress", String(initial));
      }
      dragging = true;
      stack.setPointerCapture(start.pointerId);
      if (options.motionEnabled) {
        options.setMotion("drag");
      }
    }
    progress = Math.max(0, Math.min(initial + sample.x / width, 1));
    if (options.motionEnabled && frame === null) {
      frame = requestAnimationFrame(paint);
    }
  };
  const release = (event: PointerEvent) => {
    if (event.pointerId !== start.pointerId) {
      return;
    }
    const sample = point(event);
    const back =
      dragging &&
      shouldReturn(initial * width + sample.x, width, motion.release(sample, "horizontal"))
        ? availableBack(stack)
        : null;
    // Queue rebound first. A synchronous page pop replaces it; a draft guard
    // keeps the current page and receives the ordinary button action only.
    cancel();
    back?.click();
  };
  window.addEventListener("pointermove", move, { signal, capture: true });
  window.addEventListener("pointerup", release, { signal, capture: true });
  window.addEventListener("pointercancel", cancel, { signal });
  window.addEventListener("pointerdown", cancel, { signal, capture: true });
  window.addEventListener("blur", cancel, { signal });
  document.addEventListener("visibilitychange", cancel, { signal });
  stack.addEventListener(
    "lostpointercapture",
    (event) => {
      if (event.target === stack) {
        cancel();
      }
    },
    { signal },
  );
}

export function useBackSwipe(options: SwipeOptions) {
  const { element, entryId, enabled, motionEnabled } = options;
  useLayoutEffect(() => {
    if (!enabled) {
      return;
    }
    const stack = element.current!;
    let controller: AbortController | undefined;
    const start = (event: PointerEvent) => {
      if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) {
        return;
      }
      const bounds = stack.getBoundingClientRect();
      const edge = (event.clientX - bounds.left) / bounds.width <= 0.1;
      if (!ownsSwipe(event.target, stack) || !availableBack(stack)) {
        return;
      }
      controller = new AbortController();
      trackSwipe(stack, event, options, controller, edge);
    };
    stack.addEventListener("pointerdown", start);
    return () => {
      controller?.abort();
      stack.removeEventListener("pointerdown", start);
    };
  }, [element, entryId, enabled, motionEnabled]);
}

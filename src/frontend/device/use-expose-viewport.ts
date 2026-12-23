import { useCallback, useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import type { AppId } from "./app-session.ts";
import { isExposeCardOutside, placeExposeCard } from "./expose-layout.ts";
import type { ExposeDrag, ExposeLayout } from "./expose-layout.ts";

export const emptyExposeDrag: ExposeDrag = { x: 0, y: 0, app: null };

export function useExposeViewport({
  workspace,
  active,
  interactive,
  apps,
  layout,
  selectedIndex,
  quittingApp,
  screenHeight,
}: {
  workspace: RefObject<HTMLDivElement | null>;
  active: boolean;
  interactive: boolean;
  apps: AppId[];
  layout: ExposeLayout;
  selectedIndex: number;
  quittingApp: AppId | null;
  screenHeight: number;
}) {
  const drag = useRef(emptyExposeDrag);
  const frame = useRef<number | null>(null);
  const paint = useRef<(() => void) | null>(null);
  const wasActive = useRef(false);

  useLayoutEffect(() => {
    if (!active && !wasActive.current) {
      return;
    }
    wasActive.current = active;
    const element = workspace.current!;
    if (!active) {
      const layers = element.querySelectorAll<HTMLElement>(":scope > .app-deck > .app-layer");
      drag.current = emptyExposeDrag;
      element.removeAttribute("data-expose-dragging");
      for (const layer of layers) {
        layer.style.transform = "";
        layer.style.zIndex = "";
        layer.removeAttribute("data-expose-culled");
      }
      return;
    }
    // Resolve the retained page and its separate hit target once, outside the drag loop.
    const cards = apps.map((app) => ({
      app,
      layer: element.querySelector<HTMLElement>(
        `:scope > .app-deck > .app-layer[data-app="${app}"]`,
      )!,
      target: element.querySelector<HTMLElement>(
        `:scope > .expose > .expose-item[data-app="${app}"]`,
      )!,
    }));
    // The foreground still has its drag transform. Release the radius in the same
    // layout pass as the new transform so both interpolate from the displayed frame.
    const releasing = element.hasAttribute("data-expose-release");
    if (releasing) {
      cards[0]!.layer.style.borderRadius = "";
    }
    // Keep the hit surface at its natural size. Only its transform changes while dragging.
    for (const { target } of cards) {
      target.style.width = `${layout.width}px`;
      target.style.height = `${layout.height + layout.captionHeight}px`;
      target.style.setProperty("--expose-caption-height", `${layout.captionHeight}px`);
      target.style.setProperty("--expose-card-height", `${layout.height}px`);
    }
    if (!interactive || quittingApp) {
      drag.current = emptyExposeDrag;
    }
    paint.current = () => {
      const { x, y, app: draggedApp } = drag.current;
      if (releasing && (x || y)) {
        element.removeAttribute("data-expose-release");
      }
      element.toggleAttribute("data-expose-dragging", x !== 0 || y !== 0);
      cards.forEach(({ app, layer, target }, index) => {
        const card = placeExposeCard(layout, index, selectedIndex, x);
        const top = card.top + (app === draggedApp ? y : 0);
        const layerTop = app === quittingApp ? -screenHeight : top;
        const outside = isExposeCardOutside(layout, card);
        const zIndex = card.zIndex === undefined ? "" : String(card.zIndex);
        layer.style.transform = `translate(${card.left}px, ${layerTop}px) scale(${card.scale})`;
        layer.style.zIndex = zIndex;
        layer.toggleAttribute("data-expose-culled", outside);

        target.style.transform = `translate(${card.left}px, ${top}px) scale(${card.scale / layout.scale})`;
        target.style.zIndex = zIndex;
        target.toggleAttribute("data-expose-culled", outside);
      });
    };
    paint.current();
    return () => {
      element.removeAttribute("data-expose-release");
      if (frame.current !== null) {
        cancelAnimationFrame(frame.current);
        frame.current = null;
      }
      paint.current = null;
    };
  }, [workspace, active, interactive, apps, layout, selectedIndex, quittingApp, screenHeight]);

  // Pointer events retain their full sampling rate for velocity, while only the latest
  // position is written to the page and hit targets before each frame.
  return useCallback((next: ExposeDrag) => {
    drag.current = next;
    if (frame.current === null && paint.current) {
      frame.current = requestAnimationFrame(() => {
        frame.current = null;
        paint.current?.();
      });
    }
  }, []);
}

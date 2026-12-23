import { useRef, useEffect, type PointerEvent, type MouseEvent } from "react";
import type { AppId } from "./app-session.ts";
import { exposeSwipeSteps, type ExposeLayout, type ExposeDrag } from "./expose-layout.ts";
import { SwipeMotion } from "../system/swipe-motion.ts";

interface Gesture {
  pointer: number;
  x: number;
  y: number;
  axis: "x" | "y" | null;
  app: AppId | null;
  dx: number;
  dy: number;
  motion: SwipeMotion;
}

export interface ExposeControls {
  apps: AppId[];
  selectedIndex: number;
  layout: ExposeLayout;
  deviceScale: number;
  visible: boolean;
  blocked: boolean;
  onDrag: (drag: ExposeDrag) => void;
  onSelect: (index: number) => void;
  onQuit: (app: AppId) => void;
}

// A tap must finish its native click before we uncover the retained app. Opening
// on pointerup lets mobile Chrome dispatch a click to the control underneath.
export function useExposeGesture({
  apps,
  selectedIndex,
  layout,
  deviceScale,
  visible,
  blocked,
  onDrag,
  onQuit,
  onSelect,
}: ExposeControls) {
  const gesture = useRef<Gesture | null>(null);
  const suppressClick = useRef(false);
  function cancel() {
    if (gesture.current) {
      gesture.current = null;
      onDrag({ x: 0, y: 0, app: null });
    }
  }
  useEffect(() => {
    if (!visible || blocked) {
      cancel();
    }
  }, [visible, blocked]);
  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (blocked || !event.isPrimary || event.button !== 0) {
      return;
    }
    suppressClick.current = false;
    const target = event.target as Element;
    if (target.closest(".expose-close")) {
      return;
    }
    const button = target.closest<HTMLButtonElement>("[data-expose-app]");
    gesture.current = {
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      axis: null,
      app: (button?.dataset.exposeApp as AppId | undefined) ?? null,
      dx: 0,
      dy: 0,
      motion: new SwipeMotion({ x: 0, y: 0, time: event.timeStamp }),
    };
    // Keep the native click on its button. Captured moves still bubble to the strip.
    (button ?? event.currentTarget).setPointerCapture(event.pointerId);
    // WebKit also cancels the tap click if pointerdown on a touchscreen is canceled.
    if (event.pointerType === "mouse") {
      event.preventDefault();
    }
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (!current || current.pointer !== event.pointerId) {
      return;
    }
    current.dx = (event.clientX - current.x) / deviceScale;
    current.dy = (event.clientY - current.y) / deviceScale;
    current.motion.record({ x: current.dx, y: current.dy, time: event.timeStamp });
    if (!current.axis && Math.max(Math.abs(current.dx), Math.abs(current.dy)) > 8) {
      suppressClick.current = true;
      current.axis = Math.abs(current.dx) > Math.abs(current.dy) ? "x" : "y";
    }
    const travel = current.dx * layout.direction;
    const edge = Math.max(
      -(apps.length - 1 - selectedIndex) * layout.stride,
      Math.min(selectedIndex * layout.stride, travel),
    );
    onDrag({
      x: current.axis === "x" ? (edge + (travel - edge) * 0.3) * layout.direction : 0,
      y: current.axis === "y" ? Math.min(0, current.dy) : 0,
      app: current.app,
    });
  };
  const end = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (!current || current.pointer !== event.pointerId) {
      return;
    }
    gesture.current = null;
    onDrag({ x: 0, y: 0, app: null });
    if (current.axis === "x") {
      const distance = (event.clientX - current.x) / deviceScale;
      const velocity = current.motion.release(
        { x: distance, y: (event.clientY - current.y) / deviceScale, time: event.timeStamp },
        "horizontal",
      );
      const next = selectedIndex + exposeSwipeSteps(layout, distance, velocity);
      onSelect(Math.max(0, Math.min(apps.length - 1, next)));
    } else if (current.axis === "y" && current.dy <= -90 && current.app) {
      onQuit(current.app);
    }
  };

  return {
    onPointerDown: start,
    onPointerMove: move,
    onPointerUp: end,
    onPointerCancel: cancel,
    onLostPointerCapture: cancel,
    onClickCapture(event: MouseEvent<HTMLDivElement>) {
      if (suppressClick.current && event.detail !== 0) {
        event.preventDefault();
        event.stopPropagation();
        suppressClick.current = false;
      }
    },
  };
}

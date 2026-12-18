import type { ExposeLayout } from "./expose-layout.ts";
import { useEffect, useRef } from "react";
import type { ButtonHTMLAttributes, RefObject } from "react";
import type { ScreenLock } from "./use-screen-lock.ts";
import { useSystemMotion } from "../system/system-motion.tsx";
import { createHomePreview } from "./home-preview.ts";
import { SwipeMotion } from "../system/swipe-motion.ts";

const SWIPE_DISTANCE = 70;
const PAUSE_RADIUS = 12;
const EXPOSE_PAUSE_MS = 150;
// Logical pixels per millisecond; device scaling must not change release intent.
const STILL_RELEASE_SPEED = 0.2;

interface HomeSwipe {
  enabled: boolean;
  visible: boolean;
  sessionKey: string;
  exposeLayout: ExposeLayout;
  workspace: RefObject<HTMLDivElement | null>;
  lockState: ScreenLock;
  onHome: () => void;
  onExpose: () => void;
  onUnlock: () => void;
  consumeClick: () => void;
  beginClick: () => void;
}

/** Pointer capture starts only on the Home button, leaving app scrolling untouched. */
export function useHomeSwipe(options: HomeSwipe): ButtonHTMLAttributes<HTMLButtonElement> {
  const motionEnabled = useSystemMotion();
  const latest = useRef(options);
  latest.current = options;
  const gesture = useRef<{
    id: number;
    x: number;
    y: number;
    scale: number;
    upward: number;
    pauseOrigin: { x: number; y: number; time: number } | null;
    motion: SwipeMotion;
    preview: ReturnType<typeof createHomePreview> | null;
  } | null>(null);
  const cancel = () => {
    if (gesture.current) {
      gesture.current.preview?.end();
      latest.current.consumeClick();
    }
    gesture.current = null;
  };
  useEffect(() => {
    cancel();
    return cancel;
  }, [options.enabled, options.visible, options.sessionKey, options.lockState, motionEnabled]);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) {
        cancel();
      }
    };
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("blur", cancel);
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);
  return {
    onPointerDown: (event) => {
      if (!options.enabled || !options.visible || !event.isPrimary || event.button !== 0) {
        return;
      }
      latest.current.beginClick();
      const scale =
        event.currentTarget.getBoundingClientRect().width / event.currentTarget.clientWidth;
      gesture.current = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        scale,
        upward: 0,
        preview:
          motionEnabled && options.lockState === "unlocked" && options.sessionKey !== "expose"
            ? createHomePreview(options.workspace.current!, options.exposeLayout)
            : null,
        pauseOrigin: null,
        motion: new SwipeMotion({
          x: event.clientX / scale,
          y: event.clientY / scale,
          time: event.timeStamp,
        }),
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event) => {
      const current = gesture.current;
      if (!current || current.id !== event.pointerId) {
        return;
      }
      const horizontal = Math.abs(event.clientX - current.x) / current.scale;
      current.motion.record({
        x: event.clientX / current.scale,
        y: event.clientY / current.scale,
        time: event.timeStamp,
      });
      const upward = (current.y - event.clientY) / current.scale;
      current.upward = upward > horizontal || current.upward > 8 ? Math.max(0, upward) : 0;
      current.preview?.move(current.upward);
      if (Math.max(horizontal, Math.abs(upward)) > 8) {
        latest.current.consumeClick();
      }
      // Once raised far enough, small drift across the entry threshold is still a pause.
      const minimumUpward = current.pauseOrigin ? SWIPE_DISTANCE - PAUSE_RADIUS : SWIPE_DISTANCE;
      if (current.upward < minimumUpward || latest.current.lockState !== "unlocked") {
        current.pauseOrigin = null;
        return;
      }
      // Fingers drift while held. Keep the pause origin within a logical-pixel radius;
      // continued travel beyond that radius starts a new pause at the current position.
      if (
        current.pauseOrigin &&
        Math.hypot(event.clientX - current.pauseOrigin.x, event.clientY - current.pauseOrigin.y) /
          current.scale <=
          PAUSE_RADIUS
      ) {
        return;
      }
      current.pauseOrigin = { x: event.clientX, y: event.clientY, time: event.timeStamp };
    },
    onPointerUp: (event) => {
      const current = gesture.current;
      if (!current || current.id !== event.pointerId) {
        return;
      }
      gesture.current = null;
      // A pause only changes release intent. No timer can move the page under a held finger.
      const origin = current.pauseOrigin;
      const paused =
        origin &&
        event.timeStamp - origin.time >= EXPOSE_PAUSE_MS &&
        Math.hypot(event.clientX - origin.x, event.clientY - origin.y) <=
          PAUSE_RADIUS * current.scale;
      if (current.upward < (paused ? SWIPE_DISTANCE - PAUSE_RADIUS : SWIPE_DISTANCE)) {
        current.preview?.end();
        return;
      }
      latest.current.consumeClick();
      const releaseSpeed = current.motion.release(
        {
          x: event.clientX / current.scale,
          y: event.clientY / current.scale,
          time: event.timeStamp,
        },
        "upward",
      );
      if (latest.current.lockState === "locked") {
        latest.current.onUnlock();
      } else if (latest.current.lockState === "unlocked") {
        // Only release commits navigation. Pulling down cancels even above the threshold.
        if (releaseSpeed < -STILL_RELEASE_SPEED && !paused) {
          current.preview?.end();
          return;
        }
        if (paused || releaseSpeed <= STILL_RELEASE_SPEED) {
          current.preview?.end(releaseSpeed, "expose");
          latest.current.onExpose();
          return;
        } else {
          latest.current.onHome();
        }
      }
      current.preview?.end(releaseSpeed, "home");
    },
    onPointerCancel: cancel,
    onLostPointerCapture: cancel,
    onBlur: cancel,
  };
}

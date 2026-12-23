import type { ExposeLayout } from "./expose-layout.ts";
import { useEffect, useRef } from "react";
import type { ButtonHTMLAttributes, RefObject } from "react";
import { useButtonHold } from "./use-button-hold.ts";
import type { ScreenLock } from "./use-screen-lock.ts";
import { useHomeSwipe } from "./use-home-swipe.ts";

export interface HomeControl {
  gestures: boolean;
  visible: boolean;
  sessionKey: string;
  exposeLayout: ExposeLayout;
  workspace: RefObject<HTMLDivElement | null>;
  lockState: ScreenLock;
  editingHome: boolean;
  onFinishEditing: () => void;
  wake: () => void;
  unlock: () => void;
  onHome: () => void;
  onExpose: () => void;
}

export function useHomeControl(options: HomeControl): ButtonHTMLAttributes<HTMLButtonElement> {
  const lastTap = useRef<number | null>(null);
  const suppressClick = useRef(false);
  const clearTap = () => {
    lastTap.current = null;
  };
  useEffect(() => {
    if (options.sessionKey !== "home" || options.lockState !== "unlocked" || !options.visible) {
      clearTap();
    }
  }, [options.sessionKey, options.lockState, options.visible]);
  useEffect(() => {
    window.addEventListener("blur", clearTap);
    document.addEventListener("visibilitychange", clearTap);
    return () => {
      window.removeEventListener("blur", clearTap);
      document.removeEventListener("visibilitychange", clearTap);
    };
  }, []);
  function press() {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    const current = options;
    if (current.lockState !== "unlocked") {
      if (current.lockState === "asleep") {
        current.wake();
      }
      return;
    }
    if (current.editingHome) {
      current.onFinishEditing();
      return;
    }
    const now = performance.now();
    if (lastTap.current !== null && now - lastTap.current <= 280) {
      lastTap.current = null;
      current.onExpose();
    } else {
      lastTap.current = now;
      current.onHome();
    }
  }
  const button = useButtonHold({
    enabled: options.visible,
    // Keep a held Home through the wake from asleep to locked.
    sessionKey: options.sessionKey + (options.lockState === "unlocked" ? "active" : "lock"),
    onStart: options.lockState === "asleep" ? options.wake : undefined,
    onHold: options.lockState !== "unlocked" ? options.unlock : undefined,
    onPress: press,
  });
  const swipe = useHomeSwipe({
    ...options,
    enabled: options.gestures,
    onUnlock: options.unlock,
    consumeClick: () => {
      suppressClick.current = true;
      lastTap.current = null;
    },
    beginClick: () => {
      suppressClick.current = false;
    },
  });

  const control = options.gestures ? { ...swipe, onClick: press } : button;
  return {
    ...control,
    onBlur: (e) => {
      clearTap();
      control.onBlur?.(e);
    },
  };
}

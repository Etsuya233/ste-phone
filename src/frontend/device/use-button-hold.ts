import { useEffect, useRef, type ButtonHTMLAttributes } from "react";
interface Hold {
  onPress(): void;
  onHold?: () => void;
  onStart?: () => void;
  enabled: boolean;
  sessionKey: string;
}
type Press =
  | { kind: "key"; key: string; consumed: boolean }
  | {
      kind: "pointer";
      id: number;
      x: number;
      y: number;
      scale: number;
      consumed: boolean;
    };

/** One input owns the timer until release. Canceled gestures must consume the late click. */
export function useButtonHold(options: Hold): ButtonHTMLAttributes<HTMLButtonElement> {
  const latest = useRef(options);
  latest.current = options;
  const press = useRef<Press | null>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressClick = useRef(false);
  const clearHold = () => {
    if (hold.current !== null) {
      clearTimeout(hold.current);
    }
    hold.current = null;
  };
  const cancel = () => {
    clearHold();
    if (press.current) {
      suppressClick.current = true;
    }
    press.current = null;
  };

  useEffect(() => cancel, [options.enabled, options.sessionKey]);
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

  function begin() {
    const current = latest.current;
    current.onStart?.();
    if (!current.onHold) {
      return;
    }
    hold.current = setTimeout(() => {
      hold.current = null;
      if (press.current) {
        press.current.consumed = true;
        suppressClick.current = true;
        latest.current.onHold?.();
      }
    }, 600);
  }

  return {
    onClick: () => {
      if (!suppressClick.current && options.enabled) {
        options.onPress();
      }
      suppressClick.current = false;
    },
    // Cancel the menu only. Canceling pointerdown would also drop WebKit's short tap.
    onContextMenu: (event) => event.preventDefault(),
    onPointerDown: (event) => {
      if (!event.isPrimary || event.button !== 0 || !options.enabled || press.current) {
        return;
      }
      suppressClick.current = false;
      press.current = {
        kind: "pointer",
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        scale: event.currentTarget.getBoundingClientRect().width / event.currentTarget.clientWidth,
        consumed: false,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      begin();
    },
    onPointerMove: (event) => {
      const current = press.current;
      if (current?.kind !== "pointer" || current.id !== event.pointerId || current.consumed) {
        return;
      }
      const horizontal = Math.abs(event.clientX - current.x) / current.scale;
      const upward = (current.y - event.clientY) / current.scale;
      if (horizontal > 12 || Math.abs(upward) > 12) {
        cancel();
      }
    },
    onPointerUp: (event) => {
      const current = press.current;
      if (current?.kind !== "pointer" || current.id !== event.pointerId) {
        return;
      }
      clearHold();
      press.current = null;
    },
    onPointerCancel: cancel,
    onLostPointerCapture: cancel,
    onKeyDown: (event) => {
      if (event.key !== " " && event.key !== "Enter") {
        return;
      }
      event.preventDefault();
      if (!options.enabled || event.repeat || press.current) {
        return;
      }
      suppressClick.current = false;
      press.current = { kind: "key", key: event.key, consumed: false };
      begin();
    },
    onKeyUp: (event) => {
      const current = press.current;
      if (current?.kind !== "key" || current.key !== event.key) {
        return;
      }
      event.preventDefault();
      clearHold();
      press.current = null;
      if (!current.consumed) {
        event.currentTarget.click();
      }
    },

    onBlur: cancel,
  };
}

import { useLayoutEffect, type RefObject } from "react";

// Observe just the current press. Pivot, back and tile editing retain pointer capture.
export function usePressTilt(panel: RefObject<HTMLElement | null>, enabled: boolean) {
  useLayoutEffect(() => {
    if (!enabled) {
      return;
    }
    const root = panel.current!;
    let release: (() => void) | undefined;

    function press(event: PointerEvent) {
      release?.();
      if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) {
        return;
      }
      const target = event.target.closest<HTMLElement>(
        "button:enabled:is(.home-app, .ios-button, .ios-cell--action, [data-pressable]), .ios-radio-choice:has(input:enabled)",
      );
      if (!target) {
        return;
      }
      const rect = target.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      const slop = (7 * rect.width) / target.offsetWidth;
      target.style.setProperty("--tilt-x", -y * 14 + "deg");
      target.style.setProperty("--tilt-y", x * Math.min(14, 1200 / rect.width) + "deg");
      target.setAttribute("data-tilting", "");

      const controller = new AbortController();
      const options = { signal: controller.signal, capture: true };
      const end = () => {
        controller.abort();
        target.removeAttribute("data-tilting");
        target.style.removeProperty("--tilt-x");
        target.style.removeProperty("--tilt-y");
        release = undefined;
      };
      release = end;
      window.addEventListener(
        "pointermove",
        (next) => {
          if (Math.hypot(next.clientX - event.clientX, next.clientY - event.clientY) >= slop) {
            end();
          }
        },
        options,
      );
      window.addEventListener("pointerup", end, options);
      window.addEventListener("pointercancel", end, options);
      window.addEventListener("blur", end, options);
      document.addEventListener("visibilitychange", end, options);
    }
    root.addEventListener("pointerdown", press, true);
    return () => {
      release?.();
      root.removeEventListener("pointerdown", press, true);
    };
  }, [panel, enabled]);
}

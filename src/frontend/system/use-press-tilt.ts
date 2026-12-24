import { useLayoutEffect, type RefObject } from "react";

// Delegation keeps hundreds of rows free of individual gesture listeners. Native
// :active owns release/cancel, so this never captures a pointer from Home or a swipe.
export function usePressTilt(panel: RefObject<HTMLElement | null>, enabled: boolean) {
  useLayoutEffect(() => {
    if (!enabled) {
      return;
    }
    const root = panel.current!;
    function press(event: PointerEvent) {
      if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) {
        return;
      }
      const target = event.target.closest<HTMLElement>(
        "button:enabled, .ios-radio-choice:has(input:enabled)",
      );
      if (!target) {
        return;
      }
      const rect = target.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      target.style.setProperty("--tilt-x", `${-y * 14}deg`);
      target.style.setProperty("--tilt-y", `${x * Math.min(14, 1200 / rect.width)}deg`);
    }
    root.addEventListener("pointerdown", press, true);
    return () => root.removeEventListener("pointerdown", press, true);
  }, [panel, enabled]);
}

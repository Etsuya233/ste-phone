import type { ExposeLayout } from "./expose-layout.ts";

/** Only the foreground follows the gesture. Other apps stay hidden until pointer-up. */
export function createHomePreview(workspace: HTMLElement, layout: ExposeLayout) {
  const layer = workspace.querySelector<HTMLElement>(
    ":scope > .app-deck > .app-layer:not([hidden])",
  );
  if (layer?.matches(".app-layer--entering, .app-layer--resuming, .app-layer--leaving")) {
    return null;
  }
  const height = workspace.clientHeight;
  const home = workspace.querySelector<HTMLElement>(".home-layer")!;
  // Resume from the actual pose if another swipe interrupts the rebound.
  const transform = layer ? getComputedStyle(layer).transform : "none";
  const start = transform === "none" ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(transform);
  let frame: number | null = null;
  let distance = 0;
  function paint() {
    frame = null;
    const progress = 1 - Math.exp(-distance / (height * 0.22));
    if (!workspace.hasAttribute("data-home-drag")) {
      workspace.setAttribute("data-home-drag", "");
    }
    home.style.setProperty("--home-reveal", String(layer ? Math.min(1, progress * 1.65) : 1));
    if (!layer) {
      home.style.setProperty("--home-lift", -progress * 14 + "px");
      return;
    }
    const shrink = 1 - start.a + progress * (start.a - 0.58);
    const top = start.f + (height * 0.1 - start.f) * progress;
    const left = (shrink * layout.viewportWidth) / 2;
    layer.style.transform = `translate(${left}px, ${top}px) scale(${1 - shrink})`;
    layer.style.borderRadius =
      (layout.arrangement === "stack" ? 48 : 6) * Math.min(1, shrink / (1 - layout.scale)) + "px";
  }
  return {
    move(upward: number) {
      distance = upward;
      frame ??= requestAnimationFrame(paint);
    },
    end(speed = 0, destination: "home" | "expose" | "cancel" = "cancel") {
      if (frame !== null) {
        cancelAnimationFrame(frame);
      }
      workspace.removeAttribute("data-home-drag");
      home.style.removeProperty("--home-reveal");
      home.style.removeProperty("--home-lift");
      if (layer && destination === "expose" && layer.style.transform) {
        // Keep the last painted pose until the Expose layout writes its destination.
        workspace.setAttribute("data-expose-release", "");
        return;
      }
      if (layer) {
        layer.style.setProperty(
          "--home-duration",
          Math.round(350 - Math.min(1, Math.abs(speed) / 2) * 50) + "ms",
        );
        layer.style.transform = "";
        layer.style.borderRadius = "";
      }
    },
  };
}

/** Keep the same top-left transform origin as Expose, so its CSS transition
 * starts at the last painted position even when the phone itself is scaled. */
export function createHomePreview(workspace: HTMLElement) {
  const layer = workspace.querySelector<HTMLElement>(".app-layer:not([hidden])")!;
  if (layer.matches(".app-layer--entering, .app-layer--resuming, .app-layer--leaving")) {
    return null;
  }
  let frame: number | null = null;
  let distance = 0;
  const height = workspace.clientHeight;
  function paint() {
    frame = null;
    const progress = 1 - Math.exp(-distance / (height * 0.2));
    // Scale around the center and lift the card slightly above it.
    layer.style.transform = `translate(${progress * 21}%, ${progress * 10}%) scale(${1 - progress * 0.42})`;
    layer.style.borderRadius = `${progress * 56}px`;
    workspace.style.setProperty("--home-reveal", String(Math.min(1, progress * 1.6)));
    workspace.setAttribute("data-home-drag", "");
  }
  return {
    move(upward: number) {
      distance = upward;
      if (frame === null) {
        frame = requestAnimationFrame(paint);
      }
    },
    end() {
      if (frame !== null) {
        cancelAnimationFrame(frame);
      }
      workspace.removeAttribute("data-home-drag");
      workspace.style.removeProperty("--home-reveal");
      layer.style.transform = "";
      layer.style.borderRadius = "";
    },
  };
}

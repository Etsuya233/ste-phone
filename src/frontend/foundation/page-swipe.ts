const editor =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]';

// Horizontal scrollers keep the entire gesture, even at their first and last item.
export function canSwipePage(target: Element, page: Element) {
  if (
    target.closest(
      editor +
        ', [role="slider"], label:has(input), .ios-segmented, [draggable="true"], iframe, canvas, [data-zoomed], .ol-viewport',
    )
  ) {
    return false;
  }
  for (let node: Element | null = target; node && node !== page; node = node.parentElement) {
    if (
      node.scrollWidth > node.clientWidth &&
      /auto|scroll/.test(getComputedStyle(node).overflowX)
    ) {
      return false;
    }
  }
  return true;
}

// Back and Pivot acquire capture only after recognizing horizontal movement.
// Track on window until then, including cancellation outside the scaled phone.
export function observePageSwipe(
  surface: HTMLElement,
  signal: AbortSignal,
  move: (event: PointerEvent) => void,
  release: (event: PointerEvent) => void,
  cancel: () => void,
) {
  window.addEventListener("pointermove", move, { signal, capture: true });
  window.addEventListener("pointerup", release, { signal, capture: true });
  window.addEventListener("pointercancel", cancel, { signal });
  window.addEventListener("pointerdown", cancel, { signal, capture: true });
  window.addEventListener("blur", cancel, { signal });
  document.addEventListener("visibilitychange", cancel, { signal });
  surface.addEventListener(
    "lostpointercapture",
    (event) => {
      if (event.target === surface) {
        cancel();
      }
    },
    { signal },
  );
}

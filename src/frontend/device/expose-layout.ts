import type { SwitcherLayout } from "../system/presentation.ts";
import type { AppId } from "./app-session.ts";

export interface ExposeDrag {
  x: number;
  y: number;
  app: AppId | null;
}
export interface ExposeLayout {
  arrangement: SwitcherLayout;
  captionHeight: number;
  viewportWidth: number;
  scale: number;
  width: number;
  height: number;
  left: number;
  top: number;
  stride: number;
  direction: 1 | -1;
}

export function exposeSwipeSteps(layout: ExposeLayout, distance: number, velocity: number): number {
  if (Math.abs(distance) < 48) {
    return 0;
  }
  const direction = Math.sign(distance);
  if (layout.arrangement !== "stack") {
    return -direction;
  }
  // Project briefly in the drag direction, adding at most one card of travel.
  const momentum = Math.min(layout.stride, Math.max(0, velocity * direction * 160));
  const cards = Math.max(1, Math.round((Math.abs(distance) + momentum) / layout.stride));
  return -direction * layout.direction * cards;
}

export function createExposeLayout(
  screen: { width: number; height: number; bottom: number; status: number },
  arrangement: SwitcherLayout,
): ExposeLayout {
  // The strip keeps the app name below the live page and both neighbours in view.
  // Reserve the real status row and the on-screen keys before scaling the page.
  if (arrangement === "strip") {
    const captionHeight = 52;
    const available = screen.height - screen.status - screen.bottom - captionHeight;
    const scale = Math.min(0.76, Math.max(1, available - 24) / screen.height);
    const width = screen.width * scale;
    const height = screen.height * scale;
    return {
      arrangement,
      captionHeight,
      viewportWidth: screen.width,
      scale,
      width,
      height,
      left: (screen.width - width) / 2,
      top: screen.status + (available - height) / 2,
      stride: width + 14,
      direction: 1,
    };
  }
  const stacked = arrangement === "stack";
  const scale = stacked
    ? Math.min(0.78, (screen.height - screen.bottom - screen.status - 100) / screen.height)
    : Math.min(0.64, (screen.height - screen.bottom - 240) / screen.height);
  const width = screen.width * scale;
  const height = screen.height * scale;
  return {
    arrangement,
    captionHeight: stacked ? 0 : 104,
    viewportWidth: screen.width,
    scale,
    width,
    height,
    left: (screen.width - width) / 2,
    top: stacked
      ? Math.max(screen.status + 52, (screen.height - screen.bottom - height) / 2 + 20)
      : Math.max(72, (screen.height - screen.bottom - height - 118) / 2),
    stride: stacked ? screen.width * 0.62 : width + 28,
    direction: stacked ? -1 : 1,
  };
}

/** Keep partially visible cards, including their shadow and keyboard focus ring. */
export function isExposeCardOutside(
  { viewportWidth }: ExposeLayout,
  { left, width }: { left: number; width: number },
): boolean {
  const paintMargin = 48;
  return left + width < -paintMargin || left > viewportWidth + paintMargin;
}

/** Pages and pointer targets share this geometry, including fractional movement between cards. */
export function placeExposeCard(
  layout: ExposeLayout,
  index: number,
  selectedIndex: number,
  dragX: number,
) {
  if (layout.arrangement !== "stack") {
    return {
      left: layout.left + (index - selectedIndex) * layout.stride + dragX,
      top: layout.top,
      width: layout.width,
      height: layout.height,
      scale: layout.scale,
      zIndex: undefined,
    };
  }
  const position = (index - selectedIndex) * layout.direction + dragX / layout.stride;
  const depth = Math.min(3, Math.max(0, -position));
  const factor = 1 - depth * 0.025;
  // Keep the nearest rear card inside the centered card's left gutter, including its corners
  // and header icon. Deeper history gathers toward the screen edge; newer cards enter from right.
  const offset =
    position >= 0
      ? position * layout.stride
      : Math.max(-1, position) * layout.left * 0.75 +
        Math.min(0, position + 1) * layout.left * 0.25;
  return {
    left: layout.left + offset,
    // Keep the deck's vertical center fixed so rear cards inset at both edges.
    top: layout.top + (layout.height * (1 - factor)) / 2,
    width: layout.width * factor,
    height: layout.height * factor,
    scale: layout.scale * factor,
    // Each deck has its own stacking context; recent cards cover older cards.
    zIndex: -index,
  };
}

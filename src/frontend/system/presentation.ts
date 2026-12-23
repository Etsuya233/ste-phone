import { createContext } from "react";
import type { SystemStyle } from "../../apps/settings/public.ts";

// A new transition supplies CSS for the four stack phases and the inverse
// transform for grabbing a page while a canceled swipe is still animating.
export interface PageTransition {
  name: string;
  progress(matrix: DOMMatrixReadOnly, width: number): number;
}

const slide: PageTransition = {
  name: "slide",
  progress: (matrix, width) => matrix.m41 / width,
};
const turnstile: PageTransition = {
  name: "turnstile",
  progress: (matrix) => Math.atan2(matrix.m13, matrix.m11) / (Math.PI / 2),
};

// Only structural choices belong here. Colors, metrics and keyframes live in theme CSS.
const homeButton = {
  id: "home-button",
  placement: "bezel",
  systemBack: false,
  unlock: "hold",
} as const;
const gestureBar = {
  id: "gestures",
  placement: "screen",
  systemBack: false,
  unlock: "swipe",
} as const;
const metroKeys = { id: "metro", placement: "bezel", systemBack: true, unlock: "swipe" } as const;
export type SystemNavigation = typeof homeButton | typeof gestureBar | typeof metroKeys;
export type SwitcherLayout = "carousel" | "stack" | "strip";
interface Presentation {
  switcher: SwitcherLayout;
  lockClock: "standard" | "calendar";
  indicators: "standard" | "metro";
  navigation: SystemNavigation;
  desktop: "grid" | "tiles";
  tabs: "bottom" | "pivot";
  actions: "navigation" | "application";
  titles: "standard" | "large";
  press: "scale" | "tilt";
  transition: PageTransition;
}

const standard: Presentation = {
  navigation: homeButton,
  switcher: "carousel",
  lockClock: "standard",
  indicators: "standard",
  desktop: "grid",
  tabs: "bottom",
  actions: "navigation",
  titles: "standard",
  press: "scale",
  transition: slide,
};

const gestures: Presentation = { ...standard, navigation: gestureBar };
const custom: Partial<Record<SystemStyle, Presentation>> = {
  ios26: { ...gestures, switcher: "stack" },
  material3: gestures,
  nothing: gestures,
  dark: gestures,
  metro: {
    navigation: metroKeys,
    switcher: "strip",
    lockClock: "calendar",
    indicators: "metro",
    desktop: "tiles",
    tabs: "pivot",
    actions: "application",
    titles: "large",
    press: "tilt",
    transition: turnstile,
  },
};

export function presentationFor(style: SystemStyle) {
  return custom[style] ?? standard;
}

export const SystemPresentation = createContext(standard);

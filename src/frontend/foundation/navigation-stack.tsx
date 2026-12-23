import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useBackSwipe } from "./use-back-swipe.ts";
import { useSystemMotion } from "../system/system-motion.tsx";
import { SystemPresentation } from "../system/presentation.ts";

/** Both pages are visible during a transition. Inactive apps keep their page state. */
export const PageVisible = createContext(true);

export interface Navigation<T> {
  push: (route: T) => void;
  pop: () => void;
  current: boolean;
}

/** Each entry owns its DOM and scroll position until a completed pop removes it. */
export function NavigationStack<T>({
  initialRoutes,
  active,
  children,
}: {
  initialRoutes: T[];
  active: boolean;
  children: (route: T, navigation: Navigation<T>) => ReactNode;
}) {
  const { transition } = useContext(SystemPresentation);
  const motionEnabled = useSystemMotion();
  const [entries, setEntries] = useState(() =>
    initialRoutes.map((route, id) => ({ route, id, focus: null as HTMLElement | null })),
  );
  const [motion, setMotion] = useState<"push" | "pop" | "drag" | "reset" | null>(null);
  const nextId = useRef(initialRoutes.length);
  const element = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<HTMLElement | null>(null);
  const locked = useRef(false);
  useBackSwipe({
    element,
    enabled: active && entries.length > 1 && motion !== "pop",
    entryId: entries.at(-1)!.id,
    motionEnabled,
    transition,
    setMotion,
  });
  const finish = () => {
    if (motion === "pop") {
      pendingFocus.current = entries.at(-1)!.focus;
      setEntries((previous) => previous.slice(0, -1));
    }
    element.current!.style.removeProperty("--back-progress");
    locked.current = false;
    setMotion(null);
  };
  useEffect(() => {
    if (motion && (!active || !motionEnabled)) {
      finish();
    }
  }, [active, motionEnabled, motion, entries]);
  useLayoutEffect(() => {
    if (!active || motion === "pop" || motion === "drag" || motion === "reset") {
      return;
    }
    // An entering page can already receive the next action. Only guard against
    // duplicate navigation before the new entry has committed.
    locked.current = false;
    const top = element.current!.querySelector<HTMLElement>(".navigation-entry--current")!;
    if (top.contains((top.getRootNode() as ShadowRoot).activeElement)) {
      pendingFocus.current = null;
      return;
    }
    const remembered = pendingFocus.current;
    // A route may replace its list with SQL while returning from an object detail.
    const target =
      remembered && top.contains(remembered) && !remembered.closest("[hidden], [inert], :disabled")
        ? remembered
        : top.querySelector<HTMLElement>(".ios-nav button, button, input");
    target?.focus({ preventScroll: true });
    pendingFocus.current = null;
  }, [active, motion, entries.length]);
  const push = (route: T) => {
    if (locked.current || !active) {
      return;
    }
    element.current!.style.removeProperty("--back-progress");
    locked.current = motionEnabled;
    const focus = element.current!.getRootNode() as ShadowRoot;
    setEntries((previous) => [
      ...previous,
      { route, id: nextId.current++, focus: focus.activeElement as HTMLElement | null },
    ]);
    setMotion(locked.current ? "push" : null);
  };
  const pop = () => {
    if (locked.current || !active || entries.length === 1) {
      return;
    }
    if (!motionEnabled || motion === "push") {
      pendingFocus.current = entries.at(-1)!.focus;
      setMotion(null);
      setEntries((previous) => previous.slice(0, -1));
    } else {
      locked.current = true;
      setMotion("pop");
    }
  };
  return (
    <div
      ref={element}
      data-transition={transition.name}
      className={`navigation-stack ${motion ? `navigation-stack--${motion}` : ""}`}
    >
      {entries.map((entry, index) => {
        const current = index === entries.length - 1;
        const beneath = index === entries.length - 2;
        return (
          <div
            key={entry.id}
            className={`navigation-entry ${current ? "navigation-entry--current" : ""} ${beneath ? "navigation-entry--beneath" : ""}`}
            hidden={!current && !(beneath && motion)}
            inert={!active || !current || motion === "pop"}
            onAnimationEnd={(event) => {
              if (event.target === event.currentTarget && current && motion) {
                finish();
              }
            }}
          >
            <PageVisible.Provider value={active && (current || (beneath && motion !== null))}>
              {children(entry.route, { push, pop, current: active && current && motion !== "pop" })}
            </PageVisible.Provider>
          </div>
        );
      })}
    </div>
  );
}

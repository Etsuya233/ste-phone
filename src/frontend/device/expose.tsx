import { useEffect, useRef } from "react";
import { appNames, type AppId } from "./app-session.ts";
import { AppIcon } from "../system/app-icon.tsx";
import { MetroGlyph } from "../system/metro-glyph.tsx";
import { useExposeGesture, type ExposeControls } from "./use-expose-gesture.ts";

/** The gesture layer is separate from the retained, inert application pages below it. */
export function Expose(
  props: ExposeControls & {
    onOpen: (app: AppId) => void;
    quitting: AppId | null;
    leaving: boolean;
    onLeaveEnd: () => void;
  },
) {
  const {
    apps,
    selectedIndex,
    layout,
    visible,
    blocked,
    quitting,
    leaving,
    onSelect,
    onOpen,
    onQuit,
    onLeaveEnd,
  } = props;
  const element = useRef<HTMLDivElement>(null);
  const events = useExposeGesture(props);
  const strip = layout.arrangement === "strip";
  const selected = apps[selectedIndex];
  useEffect(() => {
    if (!visible || blocked) {
      return;
    }
    const target = selected
      ? element.current!.querySelector<HTMLButtonElement>(
          `.expose-preview[data-expose-app="${selected}"]`,
        )!
      : element.current!;
    target.focus({ preventScroll: true });
  }, [visible, blocked, selected, apps.length]);

  const select = (index: number) => onSelect(Math.max(0, Math.min(apps.length - 1, index)));
  return (
    <div
      ref={element}
      className={`expose ${leaving ? "expose--leaving" : ""}`}
      role="region"
      aria-label="后台应用"
      aria-roledescription="轮播"
      tabIndex={-1}
      inert={!visible || blocked}
      {...events}
      onKeyDown={(event) => {
        if (!apps.length || blocked) {
          return;
        }
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          select(selectedIndex + (event.key === "ArrowRight" ? 1 : -1) * layout.direction);
        } else if (event.key === "Delete") {
          event.preventDefault();
          onQuit(selected!);
        }
      }}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && leaving) {
          onLeaveEnd();
        }
      }}
    >
      {apps.map((app, index) => {
        const current = selectedIndex === index;
        return (
          <div
            key={app}
            data-app={app}
            className={`expose-item ${quitting === app ? "expose-item--quitting" : ""}`}
            aria-hidden={!current}
          >
            <button
              className="expose-preview"
              data-expose-app={app}
              tabIndex={current ? 0 : -1}
              aria-label={`打开${appNames[app]}预览`}
              aria-current={current ? "true" : undefined}
              onClick={() => onOpen(app)}
            />
            <button
              className="expose-app-icon"
              data-expose-app={app}
              tabIndex={current ? 0 : -1}
              onClick={() => onOpen(app)}
              aria-label={`打开${appNames[app]}`}
            >
              {strip ? <MetroGlyph app={app} /> : <AppIcon app={app} />}
              <span>{appNames[app]}</span>
            </button>
            {strip && current && (
              <button
                type="button"
                className="expose-close"
                aria-label={`关闭${appNames[app]}`}
                onClick={() => onQuit(app)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 5l14 14M19 5 5 19" />
                </svg>
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

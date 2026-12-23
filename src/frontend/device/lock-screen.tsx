import { useContext, useLayoutEffect, useRef } from "react";
import type { CSSProperties } from "react";
import { useUnlockSwipe } from "./use-unlock-swipe.ts";
import type { WallpaperSnapshot } from "../../apps/settings/public.ts";
import { StatusBar } from "../system/status-bar.tsx";
import { useLocalTime } from "../system/use-local-time.ts";
import { SystemPresentation } from "../system/presentation.ts";

function LockClock() {
  const { lockClock } = useContext(SystemPresentation);
  const now = useLocalTime(true);
  const date = now.toISOString();
  const day = now.toLocaleDateString("zh-CN", { month: "long", day: "numeric" });
  const weekday = now.toLocaleDateString("zh-CN", { weekday: "long" });
  return (
    <div className="lock-screen-clock" data-clock={lockClock}>
      <time dateTime={date}>
        {String(now.getHours()).padStart(2, "0")}:{String(now.getMinutes()).padStart(2, "0")}
      </time>
      {lockClock === "calendar" ? (
        <div className="lock-calendar">
          <span>{weekday}</span>
          <span>{day}</span>
        </div>
      ) : (
        <div>
          {day}
          {weekday}
        </div>
      )}
    </div>
  );
}

export function LockScreen({
  swipeToUnlock,
  wallpaper,
  onUnlock,
  unlocking,
  onUnlockEnd,
}: {
  swipeToUnlock: boolean;
  wallpaper: WallpaperSnapshot;
  onUnlock: () => void;
  unlocking: boolean;
  onUnlockEnd: () => void;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const swipe = useUnlockSwipe(surface, swipeToUnlock, onUnlock);
  useLayoutEffect(() => {
    if (swipeToUnlock) {
      surface.current!.focus({ preventScroll: true });
      return;
    }
    // Keep a held Home focused while waking; a new lock starts at the visible Home.
    const root = surface.current!.getRootNode() as ShadowRoot;
    const home = [
      ...root.querySelectorAll<HTMLButtonElement>(".software-home-button, .device-home"),
    ].find((button) => button.getClientRects().length > 0);
    home!.focus({ preventScroll: true });
  }, [swipeToUnlock]);
  return (
    <div
      ref={surface}
      className={`lock-screen ${swipe.dragging ? "lock-screen--dragging" : ""}`}
      role={swipeToUnlock ? "button" : "region"}
      tabIndex={swipeToUnlock ? 0 : -1}
      aria-label={swipeToUnlock ? "锁屏，向上滑动或按 Enter 解锁" : "锁屏，长按 Home 解锁"}
      style={{ "--unlock-offset": `${swipe.offset}px` } as CSSProperties}
      inert={unlocking}
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget && event.propertyName === "opacity") {
          onUnlockEnd();
        }
      }}
      onKeyDown={(event) => {
        if (swipeToUnlock && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          onUnlock();
        }
      }}
      {...swipe.events}
    >
      <div
        className={`phone-wallpaper ${wallpaper.blur ? "phone-wallpaper--blur" : ""}`}
        style={
          wallpaper.wallpaper.kind === "image"
            ? { backgroundImage: `url(${JSON.stringify(wallpaper.url)})` }
            : undefined
        }
      />
      <div className="lock-screen-shade" />
      <StatusBar light active hideTime />
      <div className="lock-screen-content">
        <LockClock />
        <div className="lock-screen-hint" aria-hidden="true">
          <span className="lock-screen-shimmer">
            {swipeToUnlock ? <span className="lock-screen-arrow">⌃</span> : null}
            {swipeToUnlock ? "向上滑动解锁" : "长按 Home 解锁"}
          </span>
        </div>
      </div>
    </div>
  );
}

export function SleepingScreen({ onWake }: { onWake: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => button.current!.focus({ preventScroll: true }), []);
  return (
    <button
      ref={button}
      type="button"
      className="sleeping-screen"
      aria-label="屏幕已熄灭，点击唤醒"
      onClick={onWake}
    />
  );
}

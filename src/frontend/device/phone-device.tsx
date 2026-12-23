import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useReducer,
  useSyncExternalStore,
  useCallback,
  useMemo,
  memo,
} from "react";
import type { CSSProperties, MouseEvent, HTMLAttributes } from "react";
import { desktops } from "../apps/home/desktop.ts";
import { presentationFor } from "../system/presentation.ts";

import { StatusBar } from "../system/status-bar.tsx";
import { usePhoneFonts } from "../foundation/use-phone-fonts.ts";
import { useSystemMotion } from "../system/system-motion.tsx";
import { appNames, appSession, appsBeyondLimit } from "./app-session.ts";
import type { AppSession } from "./app-session.ts";
import type { AppId } from "./app-session.ts";
import { AppLimitPreview, type AppDefinition } from "./app-lifecycle.ts";
import type {
  WallpaperReader,
  HomeScreenSettings,
  DeviceModel,
  SystemStyle,
} from "../../apps/settings/public.ts";
import { deviceModels } from "./device-models.ts";
import { LockScreen, SleepingScreen } from "./lock-screen.tsx";
import { useScreenLock } from "./use-screen-lock.ts";
import { useHomeControl } from "./use-home-control.ts";
import { Expose } from "./expose.tsx";
import { createExposeLayout } from "./expose-layout.ts";
import { emptyExposeDrag as emptyDrag, useExposeViewport } from "./use-expose-viewport.ts";

type Transition = "entering" | "leaving" | "resuming" | "expose-home" | null;
const RunningApp = memo(function RunningApp({
  definition,
  active,
  foreground,
  windowVisible,
  onHome,
  onOpen,
}: {
  definition: AppDefinition;
  active: boolean;
  foreground: boolean;
  windowVisible: boolean;
  onHome: () => void;
  onOpen: (app: AppId) => void;
}) {
  useEffect(() => {
    definition.onVisibilityChange?.({ foreground, windowVisible });
  }, [definition, foreground, windowVisible]);
  return definition.render({ active, onHome, onOpen, visibility: { foreground, windowVisible } });
});
export function PhoneDevice({
  wallpaper,
  homeScreen,
  deviceModel,
  systemStyle,
  apps,
  appLimit,
  visible,
  scale,
  draggable,
  initialApp = "home",
  ...dragEvents
}: Pick<
  HTMLAttributes<HTMLDivElement>,
  "onPointerDown" | "onPointerMove" | "onPointerUp" | "onLostPointerCapture"
> & {
  scale: number;
  draggable: boolean;
  visible: boolean;
  initialApp?: AppId | "home";
  wallpaper: WallpaperReader;
  homeScreen: HomeScreenSettings;
  deviceModel: DeviceModel;
  systemStyle: SystemStyle;
  apps: Record<AppId, AppDefinition>;
  appLimit: number | null;
}) {
  usePhoneFonts("system");
  const screen = useRef<HTMLDivElement>(null);
  const workspace = useRef<HTMLDivElement>(null);
  const motionEnabled = useSystemMotion();
  const { desktop } = presentationFor(systemStyle);
  const Desktop = desktops[desktop];
  const gridDesktop = desktop === "grid";
  const lock = useScreenLock(screen, visible);
  const interactive = visible && lock.state === "unlocked";
  const [editingHome, setEditingHome] = useState(false);
  const [session, dispatch] = useReducer(appSession, {
    foreground: initialApp,
    recent: initialApp === "home" ? [] : [initialApp],
  });
  const page = session.foreground;
  const previewLimit = useCallback(
    (limit: number | null) =>
      appsBeyondLimit(session, limit)
        .reverse()
        .map((id) => {
          const warning = apps[id].quitWarning?.();
          return warning ? `${appNames[id]}（${warning}）` : appNames[id];
        }),
    [session, apps],
  );
  const [transition, setTransition] = useState<Transition>(null);
  const [origin, setOrigin] = useState({ x: "50%", y: "90%" });
  const [exposeIndex, setExposeIndex] = useState(0);
  const [quittingApp, setQuittingApp] = useState<AppId | null>(null);
  const [screenSize, setScreenSize] = useState(() => ({
    width: deviceModels[deviceModel].screenWidth,
    height: deviceModels[deviceModel].screenHeight,
    bottom: 0,
    status: 20,
  }));
  const exposeLayout = useMemo(
    () => createExposeLayout(screenSize, systemStyle),
    [screenSize, systemStyle],
  );
  const setExposeDrag = useExposeViewport({
    workspace,
    active: page === "expose",
    interactive,
    apps: session.recent,
    layout: exposeLayout,
    selectedIndex: exposeIndex,
    quittingApp,
    screenHeight: screenSize.height,
  });
  const selectedSettings = useSyncExternalStore(wallpaper.subscribe, wallpaper.getSnapshot);
  const lastApp = useRef<AppId | null>(initialApp === "home" ? null : initialApp);
  const evictOverLimit = useCallback(
    (next: AppSession) => {
      const evicted = appsBeyondLimit(next, appLimit);
      if (evicted.length === 0) {
        return;
      }
      // Automatic eviction follows the configured cap and skips the manual quit prompt.
      for (const app of evicted.reverse()) {
        apps[app].onQuit?.();
      }
      dispatch({ type: "evict", apps: evicted });
      setExposeIndex((index) => Math.min(index, next.recent.length - evicted.length - 1));
    },
    [appLimit, apps],
  );
  useLayoutEffect(() => {
    evictOverLimit(session);
  }, [evictOverLimit, session]);
  useLayoutEffect(() => {
    if (!visible) {
      return;
    }
    const measure = () => {
      const element = screen.current!;
      const size = {
        width: element.clientWidth,
        height: element.clientHeight,
        bottom: element.querySelector<HTMLElement>(".software-home")!.clientHeight,
        status: parseFloat(getComputedStyle(element).getPropertyValue("--status-height")),
      };
      setScreenSize((previous) =>
        previous.width === size.width &&
        previous.height === size.height &&
        previous.bottom === size.bottom &&
        previous.status === size.status
          ? previous
          : size,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(screen.current!);
    return () => observer.disconnect();
  }, [visible, deviceModel]);
  const completeQuit = () => {
    const removedIndex = session.recent.indexOf(quittingApp!);
    apps[quittingApp!].onQuit?.();
    dispatch({ type: "quit", app: quittingApp! });
    setExposeIndex((index) =>
      Math.max(0, Math.min(index - (removedIndex < index ? 1 : 0), session.recent.length - 2)),
    );
    setQuittingApp(null);
    setExposeDrag(emptyDrag);
  };
  useEffect(() => {
    // These changes can suppress the end event for a transition already in progress.
    if (interactive && motionEnabled) {
      return;
    }
    if (!interactive) {
      setExposeDrag(emptyDrag);
    }
    if (quittingApp) {
      completeQuit();
    }
    if (transition === "leaving" || transition === "expose-home") {
      dispatch({ type: "home" });
    }
    if (transition) {
      setTransition(null);
    }
  }, [interactive, motionEnabled, transition, quittingApp]);
  useEffect(() => {
    if (!interactive || transition || page === "expose") {
      return;
    }
    // Keep Home focused for a second keyboard press, and preserve input made during entry.
    const focused = (screen.current!.getRootNode() as ShadowRoot).activeElement;
    if (
      (page === "home" && focused?.matches(".device-home, .software-home-button")) ||
      (page !== "home" && focused?.closest(".app-layer:not([hidden])"))
    ) {
      return;
    }
    const target =
      page === "home"
        ? (screen.current!.querySelector<HTMLButtonElement>(
            `.home-layer button[data-app="${lastApp.current ?? "database"}"]:not([inert] *)`,
          ) ??
          screen.current!.querySelector<HTMLButtonElement>(".home-layer button:not([inert] *)"))
        : screen.current!.querySelector<HTMLButtonElement>(
            `.app-layer[data-app="${page}"] .navigation-entry--current .ios-nav button, .app-layer[data-app="${page}"] .app-content > .ios-page .ios-nav button`,
          );
    target?.focus({ preventScroll: true });
  }, [visible, page, transition]);
  const open = useCallback(
    (event: MouseEvent<HTMLButtonElement> | undefined, app: AppId) => {
      if (transition === "leaving" || transition === "expose-home" || quittingApp) {
        return;
      }
      if (!homeScreen.getInstalled().includes(app)) {
        throw new Error("应用未安装");
      }
      setEditingHome(false);
      if (event && motionEnabled && gridDesktop) {
        const icon = event.currentTarget.getBoundingClientRect();
        const bounds = screen.current!.getBoundingClientRect();
        setOrigin({
          x: `${(icon.left + icon.width / 2 - bounds.left) / scale}px`,
          y: `${(icon.top + icon.height / 2 - bounds.top) / scale}px`,
        });
      }
      lastApp.current = app;
      const action = { type: "open", app } as const;
      dispatch(action);
      evictOverLimit(appSession(session, action));
      setExposeDrag(emptyDrag);
      if (motionEnabled) {
        setTransition(page === "expose" ? "resuming" : "entering");
      }
    },
    [
      transition,
      quittingApp,
      homeScreen,
      gridDesktop,
      scale,
      page,
      motionEnabled,
      evictOverLimit,
      session,
      setExposeDrag,
    ],
  );
  const openApp = useCallback((app: AppId) => open(undefined, app), [open]);
  const home = useCallback(() => {
    if (page === "home") {
      return;
    }
    if (quittingApp) {
      apps[quittingApp].onQuit?.();
      dispatch({ type: "quit", app: quittingApp });
      setQuittingApp(null);
      setExposeIndex((index) => Math.max(0, Math.min(index, session.recent.length - 2)));
    }
    setExposeDrag(emptyDrag);
    if (!motionEnabled || transition === "entering" || transition === "resuming") {
      dispatch({ type: "home" });
      setTransition(null);
    } else {
      if (gridDesktop && page !== "expose") {
        const desktop = screen.current!.querySelector<HTMLElement>(".home-layer")!;
        const bounds = desktop.getBoundingClientRect();
        const icon = desktop
          .querySelector<HTMLButtonElement>(`button[data-app="${page}"]`)!
          .getBoundingClientRect();
        // Desktop-relative ratios remove both device scaling and the covered desktop's zoom.
        setOrigin({
          x: `${((icon.left + icon.width / 2 - bounds.left) / bounds.width) * desktop.clientWidth}px`,
          y: `${((icon.top + icon.height / 2 - bounds.top) / bounds.height) * desktop.clientHeight}px`,
        });
      }
      setTransition(page === "expose" ? "expose-home" : "leaving");
    }
  }, [
    gridDesktop,
    page,
    quittingApp,
    session.recent.length,
    apps,
    motionEnabled,
    transition,
    setExposeDrag,
  ]);
  // Keep retained apps' handlers stable while each call uses the committed session.
  const appNavigation = useRef({ home, openApp });
  useLayoutEffect(() => {
    appNavigation.current = { home, openApp };
  }, [home, openApp]);
  const goHomeFromApp = useCallback(() => appNavigation.current.home(), []);
  const openFromApp = useCallback((app: AppId) => appNavigation.current.openApp(app), []);
  const expose = () => {
    if (quittingApp) {
      completeQuit();
    }
    setExposeIndex(0);
    setExposeDrag(emptyDrag);
    dispatch({ type: "expose" });
    setTransition(null);
  };
  const quit = (app: AppId) => {
    if (transition || quittingApp) {
      return;
    }
    if (apps[app].onQuitRequested?.() === false) {
      openApp(app);
      return;
    }
    if (!motionEnabled) {
      const removed = session.recent.indexOf(app);
      apps[app].onQuit?.();
      dispatch({ type: "quit", app });
      setExposeIndex((index) =>
        Math.max(0, Math.min(index - (removed < index ? 1 : 0), session.recent.length - 2)),
      );
    } else {
      setQuittingApp(app);
    }
    setExposeDrag(emptyDrag);
  };
  const homeControl = useHomeControl({
    workspace,
    exposeLayout,
    deviceModel,
    visible,
    sessionKey: page,
    lockState: lock.state,
    editingHome,
    onFinishEditing: () => setEditingHome(false),
    wake: lock.wake,
    unlock: lock.unlock,
    onHome: () => {
      if (editingHome) {
        setEditingHome(false);
      } else {
        home();
      }
    },
    onExpose: () => {
      setEditingHome(false);
      expose();
    },
  });
  const homeLabel =
    lock.state === "unlocked"
      ? deviceModel === "iphone-17"
        ? "Home，上滑返回主屏幕，上滑停留查看后台；也可单击返回、双击查看后台"
        : "Home，单击返回主屏幕，双击查看后台"
      : deviceModel === "iphone-6s"
        ? "Home，短按唤醒，长按解锁"
        : "Home，向上滑动解锁";
  return (
    <div className="phone-device">
      <span className="device-mute" aria-hidden="true" />
      <span className="device-volume device-volume--up" aria-hidden="true" />
      <span className="device-volume device-volume--down" aria-hidden="true" />
      <button
        type="button"
        className="device-power"
        aria-label={lock.state === "asleep" ? "唤醒屏幕" : "锁屏"}
        onPointerDown={(event) => event.preventDefault()}
        onClick={lock.power}
      />
      <div
        className={`device-top ${draggable ? "device-top--draggable" : ""}`}
        aria-hidden="true"
        {...dragEvents}
      >
        <span className="device-camera" />
        <span className="device-speaker" />
      </div>
      <div ref={screen} className={`phone-screen phone-screen--${lock.state}`}>
        <div
          className={`device-island ${draggable ? "device-island--draggable" : ""}`}
          aria-hidden="true"
          {...dragEvents}
        />
        <div
          ref={workspace}
          inert={!interactive}
          aria-hidden={!interactive}
          className={`system-workspace ${page === "expose" ? "system-workspace--expose" : ""} ${transition === "expose-home" ? "system-workspace--expose-home" : ""}`}
        >
          <div
            className={`phone-wallpaper ${selectedSettings.blur ? "phone-wallpaper--blur" : ""}`}
            style={
              selectedSettings.wallpaper.kind === "image"
                ? {
                    backgroundImage: `url(${JSON.stringify(selectedSettings.url)})`,
                  }
                : undefined
            }
          />
          <div
            className={
              quittingApp && session.recent.length === 1
                ? "expose-shade expose-shade--closing"
                : "expose-shade"
            }
          />
          <div
            className={`home-layer ${(page !== "home" && transition !== "expose-home") || lock.state === "asleep" || lock.state === "locked" ? "home-layer--covered" : ""}`}
            inert={page !== "home" || !interactive}
          >
            <Desktop
              apps={apps}
              wallpaperUrl={
                selectedSettings.wallpaper.kind === "image" ? selectedSettings.url : undefined
              }
              onOpen={open}
              homeScreen={homeScreen}
              active={interactive && page === "home"}
              editing={editingHome}
              onEditingChange={setEditingHome}
              onUninstall={(app) => {
                if (session.recent.includes(app) && apps[app].onQuitRequested?.() === false) {
                  openApp(app);
                  return;
                }
                homeScreen.uninstall(app);
                if (session.recent.includes(app)) {
                  apps[app].onQuit?.();
                  dispatch({ type: "quit", app });
                }
              }}
            />
          </div>
          <div className="app-deck">
            {session.recent.map((app) => {
              const foreground = page === app;
              const inExpose = page === "expose";
              const active = interactive && foreground && transition !== "leaving";
              return (
                <div
                  key={app}
                  data-app={app}
                  className={`app-layer ${inExpose ? "app-layer--preview" : ""} ${quittingApp === app ? "app-layer--quitting" : ""} ${foreground && transition ? `app-layer--${transition}` : ""}`}
                  hidden={!foreground && !inExpose}
                  style={{ "--app-x": origin.x, "--app-y": origin.y } as CSSProperties}
                  onTransitionEnd={(event) => {
                    if (
                      event.target !== event.currentTarget ||
                      event.propertyName !== "transform"
                    ) {
                      return;
                    }
                    if (quittingApp === app) {
                      completeQuit();
                    } else if (foreground && transition === "leaving") {
                      dispatch({ type: "home" });
                      setTransition(null);
                    } else if (foreground && transition === "resuming") {
                      setTransition(null);
                    }
                  }}
                  onAnimationEnd={(event) => {
                    if (event.target !== event.currentTarget) {
                      return;
                    }
                    if (foreground && transition === "entering") {
                      setTransition(null);
                    }
                  }}
                >
                  <div className="app-content" inert={!active} aria-hidden={!active}>
                    <div className="app-preview-status">
                      <StatusBar light={false} active={false} />
                    </div>
                    <AppLimitPreview.Provider value={previewLimit}>
                      <RunningApp
                        definition={apps[app]}
                        active={active}
                        foreground={foreground && lock.state === "unlocked"}
                        windowVisible={interactive}
                        onHome={goHomeFromApp}
                        onOpen={openFromApp}
                      />
                    </AppLimitPreview.Provider>
                  </div>
                </div>
              );
            })}
          </div>
          {page === "expose" ? (
            <Expose
              apps={session.recent}
              selectedIndex={exposeIndex}
              layout={exposeLayout}
              deviceScale={scale}
              visible={interactive}
              blocked={transition !== null || quittingApp !== null}
              quitting={quittingApp}
              leaving={transition === "expose-home"}
              onDrag={setExposeDrag}
              onSelect={setExposeIndex}
              onOpen={openApp}
              onQuit={quit}
              onLeaveEnd={() => {
                dispatch({ type: "home" });
                setTransition(null);
              }}
            />
          ) : null}
        </div>
        {lock.state === "unlocked" && page !== "expose" ? (
          <StatusBar light={page === "home" && gridDesktop} active={visible} />
        ) : null}
        {visible && lock.state === "asleep" ? <SleepingScreen onWake={lock.wake} /> : null}
        {visible && (lock.state === "locked" || lock.state === "unlocking") ? (
          <LockScreen
            deviceModel={deviceModel}
            wallpaper={selectedSettings}
            onUnlock={lock.unlock}
            unlocking={lock.state === "unlocking"}
            onUnlockEnd={lock.finishUnlock}
          />
        ) : null}
        <div
          className="software-home"
          inert={deviceModel === "iphone-17" && lock.state === "asleep"}
        >
          {deviceModel === "iphone-6s" ? (
            <button
              type="button"
              className="software-lock"
              aria-label="锁屏"
              onPointerDown={(event) => event.preventDefault()}
              onClick={lock.power}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect x="5" y="10" width="14" height="11" rx="2" />
                <path d="M8 10V7a4 4 0 0 1 8 0v3" />
              </svg>
            </button>
          ) : null}
          <button
            type="button"
            className="software-home-button"
            aria-label={homeLabel}
            {...homeControl}
          >
            <span />
          </button>
        </div>
      </div>
      <div className="device-bottom">
        <button type="button" className="device-home" aria-label={homeLabel} {...homeControl} />
      </div>
    </div>
  );
}

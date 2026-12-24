import { resolveDeviceModel, type SystemStyle } from "../apps/settings/public.ts";
import type {
  WallpaperReader,
  HomeScreenSettings,
  AppearanceSettings,
  PerformanceSettings,
} from "../apps/settings/public.ts";
import type { AppDefinition } from "./device/app-lifecycle.ts";
import { AppFullscreen, ThemePreview } from "./device/app-lifecycle.ts";
import type { AppId } from "./device/app-session.ts";
import { useRef, useState, useSyncExternalStore } from "react";
import type { CSSProperties, PointerEvent } from "react";
import { PhoneDevice } from "./device/phone-device.tsx";
import { StEntry } from "./host/st-entry.tsx";
import type { StMenuEntry } from "./host/st-entry.tsx";
import { usePhoneInputVisibility, usePhoneViewport } from "./device/use-phone-viewport.ts";
import { deviceModels } from "./device/device-models.ts";
import { SystemMotionProvider, useSystemMotionEnabled } from "./system/system-motion.tsx";
import { presentationFor, SystemPresentation } from "./system/presentation.ts";
import { usePressTilt } from "./system/use-press-tilt.ts";

const VIEWPORT_GAP = 12;

export function PhoneApp({
  wallpaper,
  homeScreen,
  appearance,
  performance,
  apps,
  responsive = false,
  draggable = false,
  initialApp = "home",
  menuEntry,
}: {
  responsive?: boolean;
  draggable?: boolean;
  initialApp?: "home" | AppId;
  wallpaper: WallpaperReader;
  homeScreen: HomeScreenSettings;
  appearance: AppearanceSettings;
  performance: PerformanceSettings;
  apps: Record<AppId, AppDefinition>;
  menuEntry?: StMenuEntry;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const drag = useRef<{
    pointerId: number;
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const [open, setOpen] = useState(false);
  const [appFullscreen, setAppFullscreen] = useState(false);
  const [started, setStarted] = useState(false);
  const { layout, visible: viewport, measureOnOpen } = usePhoneViewport(panel, open);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const selectedAppearance = useSyncExternalStore(appearance.subscribe, appearance.getSnapshot);
  const { systemAnimations, appLimit } = useSyncExternalStore(
    performance.subscribe,
    performance.getSnapshot,
  );
  const systemMotionEnabled = useSystemMotionEnabled(systemAnimations);
  const [preview, select] = useState<SystemStyle | null>(null);
  const system = selectedAppearance.systemStyle;
  const style = preview ?? system;
  const colors = preview ? appearance.themeColors(style) : selectedAppearance;
  const presentation = presentationFor(style);
  usePressTilt(panel, systemMotionEnabled && presentation.press === "tilt");
  const deviceModel = resolveDeviceModel(selectedAppearance);
  const device = deviceModels[deviceModel];
  const { displayMode } = selectedAppearance;
  const fullscreen =
    appFullscreen ||
    displayMode === "fullscreen" ||
    (displayMode === "auto" && responsive && layout.width <= 480);
  const onScreen =
    fullscreen || !device.bottomControls || presentation.navigation.placement === "screen";
  const canDrag = !fullscreen && (displayMode === "device" || draggable);
  const scale = fullscreen
    ? 1
    : Math.min(
        1,
        (layout.width - VIEWPORT_GAP * 2) / device.width,
        (layout.height - VIEWPORT_GAP * 2) / device.height,
      );
  const width = fullscreen ? viewport.width : device.width * scale;
  const height = fullscreen ? viewport.height : device.height * scale;
  const horizontalTravel = Math.max(0, (viewport.width - width) / 2 - VIEWPORT_GAP);
  const verticalTravel = Math.max(0, (viewport.height - height) / 2 - VIEWPORT_GAP);
  const x = fullscreen ? 0 : Math.max(-horizontalTravel, Math.min(horizontalTravel, position.x));
  const y = fullscreen ? 0 : Math.max(-verticalTravel, Math.min(verticalTravel, position.y));
  usePhoneInputVisibility(panel, open, viewport, scale);
  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!canDrag || event.button !== 0) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: x,
      top: y,
    };
  };
  const moveDrag = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) {
      return;
    }
    setPosition({
      x: Math.max(
        -horizontalTravel,
        Math.min(horizontalTravel, current.left + event.clientX - current.x),
      ),
      y: Math.max(
        -verticalTravel,
        Math.min(verticalTravel, current.top + event.clientY - current.y),
      ),
    });
  };
  const openPhone = () => {
    measureOnOpen();
    setPosition({ x: 0, y: 0 });
    setStarted(true);
    setOpen(true);
    panel.current!.showModal();
  };
  return (
    <SystemMotionProvider enabled={systemMotionEnabled}>
      {menuEntry ? (
        <StEntry {...menuEntry} open={open} onOpen={openPhone} />
      ) : (
        <button
          ref={launcher}
          type="button"
          className="phone-launcher"
          aria-label="打开小手机"
          aria-controls="ste-phone-panel"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={openPhone}
        >
          手机
        </button>
      )}
      <dialog
        ref={panel}
        id="ste-phone-panel"
        className={`phone-panel ${fullscreen ? "phone-panel--responsive" : ""}`}
        data-device={deviceModel}
        data-navigation={presentation.navigation.id}
        data-controls={onScreen ? "screen" : "bezel"}
        data-press={presentation.press}
        data-system-style={style}
        data-color-scheme={colors.colorScheme}
        data-accent={colors.accentColor ?? undefined}
        data-system-animations={systemMotionEnabled ? "on" : "off"}
        aria-label="小手机"
        style={
          {
            width,
            height,
            left: viewport.left + (viewport.width - width) / 2 + x,
            top: `calc(${viewport.top + (viewport.height - height) / 2 + y}px + var(--phone-input-offset, 0px))`,
            "--device-scale": scale,
            "--device-width": `${device.width}px`,
            "--device-height": `${device.height}px`,
            "--device-bezel-height": `${device.bezel}px`,
            "--device-inset": `${device.inset}px`,
            "--screen-height": `${device.screenHeight}px`,
          } as CSSProperties
        }
        onClose={() => {
          drag.current = null;
          setOpen(false);
          setPosition({ x: 0, y: 0 });
          if (menuEntry) {
            menuEntry.button.focus();
          } else {
            launcher.current!.focus();
          }
        }}
      >
        {started ? (
          <div className="device-stage">
            <button
              type="button"
              className="phone-close"
              aria-label="关闭小手机"
              onClick={() => panel.current!.close()}
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="m5 5 10 10M15 5 5 15" />
              </svg>
            </button>
            <SystemPresentation value={presentation}>
              <AppFullscreen.Provider value={setAppFullscreen}>
                <ThemePreview value={{ system, select }}>
                  <PhoneDevice
                    visible={open}
                    wallpaper={wallpaper}
                    homeScreen={homeScreen}
                    deviceModel={deviceModel}
                    onScreen={onScreen}
                    apps={apps}
                    appLimit={appLimit}
                    initialApp={initialApp}
                    scale={scale}
                    draggable={canDrag}
                    onPointerDown={startDrag}
                    onPointerMove={moveDrag}
                    onPointerUp={() => {
                      drag.current = null;
                    }}
                    onLostPointerCapture={() => {
                      drag.current = null;
                    }}
                  />
                </ThemePreview>
              </AppFullscreen.Provider>
            </SystemPresentation>
          </div>
        ) : null}
      </dialog>
    </SystemMotionProvider>
  );
}

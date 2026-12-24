import type { SystemStyle } from "../../apps/settings/public.ts";
import { createContext, type ReactNode } from "react";
import type { HomeContent } from "../../core/launcher/home-content.ts";
import type { AppId } from "../../core/launcher/catalog.ts";

export interface AppVisibility {
  readonly foreground: boolean;
  readonly windowVisible: boolean;
}

/** Each app owns its response to these facts; hiding a window never implies quitting. */
export interface AppDefinition {
  homeContent?: HomeContent;
  render(props: {
    active: boolean;
    onHome: () => void;
    onOpen: (app: AppId) => void;
    visibility: AppVisibility;
  }): ReactNode;
  onVisibilityChange?(visibility: AppVisibility): void;
  onQuitRequested?(): boolean;
  /** 预览退出影响时只读状态，不能触发包含取消任务等副作用的退出回调。 */
  quitWarning?(): string | undefined;
  onQuit?(): void;
}

export const AppLimitPreview = createContext<((limit: number | null) => string[]) | null>(null);

/** 前台页面临时使用完整可见区域，离开时释放，不改动全局外观偏好。 */
export const AppFullscreen = createContext<((enabled: boolean) => void) | null>(null);

export const ThemePreview = createContext<{
  system: SystemStyle;
  select: (style: SystemStyle | null) => void;
} | null>(null);

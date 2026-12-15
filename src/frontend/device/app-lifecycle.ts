import { createContext, type ReactNode } from "react";
import type { AppId } from "../../core/launcher/catalog.ts";

export interface AppVisibility {
  readonly foreground: boolean;
  readonly windowVisible: boolean;
}

/** Each app owns its response to these facts; hiding a window never implies quitting. */
export interface AppDefinition {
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

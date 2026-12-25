import type { MouseEvent, Ref } from "react";
import type { HomeScreenSettings } from "../../../apps/settings/public.ts";
import type { AppId } from "../../../core/launcher/catalog.ts";
import type { AppDefinition } from "../../device/app-lifecycle.ts";
import { Home } from "./home.tsx";
import { MetroHome } from "./metro-home.tsx";

export const desktops = { grid: Home, tiles: MetroHome };
export interface DesktopActions {
  start(): void;
  search(): void;
}
export interface HomeProps {
  actions: Ref<DesktopActions>;
  apps: Record<AppId, AppDefinition>;
  wallpaperUrl?: string;
  onOpen: (event: MouseEvent<HTMLButtonElement>, app: AppId) => void;
  homeScreen: HomeScreenSettings;
  active: boolean;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  onUninstall: (app: AppId) => void;
}

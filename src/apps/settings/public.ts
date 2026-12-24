import type { AiConnection } from "../../core/ai/public.ts";
import type { AppId, HomeLayout } from "../../core/launcher/catalog.ts";
import type { TileLayout } from "../../core/launcher/tiles.ts";
export interface HomeScreenSettings {
  getInstalled(): readonly AppId[];
  getTiles(): TileLayout;
  saveTiles(layout: TileLayout): void;
  getSnapshot(): HomeLayout;
  subscribe(listener: () => void): () => void;
  install(app: AppId): void;
  uninstall(app: AppId): void;
  move(app: AppId, area: "grid" | "dock", index: number): void;
}
export type Wallpaper =
  { readonly kind: "gradient" } | { readonly kind: "image"; readonly path: string };
export interface WallpaperSnapshot {
  readonly wallpaper: Wallpaper;
  readonly blur: boolean;
  readonly url: string | undefined;
}
export interface WallpaperReader {
  getSnapshot(): WallpaperSnapshot;
  subscribe(listener: () => void): () => void;
}
export interface ModelConnectionSummary {
  readonly id: string;
  readonly name: string;
  readonly model: string;
}
export type ModelConnectionSnapshot = ModelConnectionSummary & AiConnection;
export interface ModelConnectionsSnapshot {
  readonly connections: readonly ModelConnectionSummary[];
  readonly defaultModelConnectionId: string | null;
}
export interface ModelPreference {
  getSnapshot(): string | null;
  subscribe(listener: () => void): () => void;
  select(id: string): void;
}
export interface GameAgentOptions {
  /** @deprecated 仅供读取旧游戏设置。 */
  requestLimit: number | null;
  maxTokens: number | null;
  retries: number;
  retrySeconds: number;
}

export type MindReaderChatMode = "interrupt" | "steer";
export interface GameModelPreference extends ModelPreference {
  getOverride(app: AppId): string | null;
  setOverride(app: AppId, id: string | null): void;
  mindReaderStoryTools(): boolean;
  setMindReaderStoryTools(enabled: boolean): void;
  mindReaderChatMode(): MindReaderChatMode;
  setMindReaderChatMode(mode: MindReaderChatMode): void;
  getAgentOptions(): GameAgentOptions;
  setAgentOptions(change: Partial<GameAgentOptions>): void;
}
export interface ModelConnectionsReader {
  getSnapshot(): ModelConnectionsSnapshot;
  subscribe(listener: () => void): () => void;
  /** Explicitly copies credentials for a caller-owned request. */
  getConnection(id: string): ModelConnectionSnapshot;
}

export type WechatSendMode = "immediate" | "delayed";
export interface WechatPreferences {
  getSnapshot(): WechatSendMode;
  subscribe(listener: () => void): () => void;
  setSendMode(mode: WechatSendMode): void;
  getHistoryMessageLimit(): number;
  setHistoryMessageLimit(limit: number): void;
}

export const deviceOptions = [
  { value: "iphone-6s", label: "iPhone 6s", detail: "经典边框与圆形按键" },
  { value: "iphone-17", label: "iPhone 17", detail: "全面屏与灵动岛" },
  { value: "lumia", label: "Lumia", detail: "彩色一体机身与方角屏幕" },
] as const;
export type DeviceModel = (typeof deviceOptions)[number]["value"];
export type DeviceChoice = DeviceModel | "auto";
export function resolveDeviceModel({
  deviceModel,
  systemStyle,
}: Pick<AppearanceSnapshot, "deviceModel" | "systemStyle">): DeviceModel {
  return deviceModel === "auto" ? systemThemeCatalog[systemStyle].defaultDevice : deviceModel;
}
export const displayModes = ["auto", "fullscreen", "device"] as const;
export type DisplayMode = (typeof displayModes)[number];

export function isDisplayMode(value: unknown): value is DisplayMode {
  return displayModes.some((mode) => mode === value);
}

import {
  colorSchemes,
  isAccentSupported,
  isColorScheme,
  isSystemStyle,
  isValidAccentForStyle,
  material3AccentPresets,
  metroAccentPresets,
  resolveThemeAccent,
  resolveThemeColorScheme,
  systemStyles,
  systemChoices,
  systemThemeCatalog,
  type ColorScheme,
  type SystemStyle,
  type SystemThemeSpec,
  type ThemeAccentPreset,
} from "./theme-catalog.ts";

export {
  colorSchemes,
  isAccentSupported,
  isColorScheme,
  isSystemStyle,
  isValidAccentForStyle,
  material3AccentPresets,
  metroAccentPresets,
  resolveThemeAccent,
  resolveThemeColorScheme,
  systemStyles,
  systemChoices,
  systemThemeCatalog,
  type ColorScheme,
  type SystemStyle,
  type SystemThemeSpec,
  type ThemeAccentPreset,
};
export interface AppearanceSnapshot {
  readonly displayMode: DisplayMode;
  readonly deviceModel: DeviceChoice;
  readonly systemStyle: SystemStyle;
  readonly colorScheme: ColorScheme;
  readonly accentColor: string | null;
}
export interface AppearanceSettings {
  getSnapshot(): AppearanceSnapshot;
  themeColors(style: SystemStyle): Pick<AppearanceSnapshot, "colorScheme" | "accentColor">;
  subscribe(listener: () => void): () => void;
  setDisplayMode(value: DisplayMode): void;
  setDeviceModel(value: DeviceChoice): void;
  setSystemStyle(value: SystemStyle): void;
  setColorScheme(value: ColorScheme, style?: SystemStyle): void;
  setAccentColor(value: string, style?: SystemStyle): void;
}

export interface PerformanceSnapshot {
  readonly systemAnimations: boolean;
  readonly appLimit: number | null;
}

export interface PerformanceSettings {
  getSnapshot(): PerformanceSnapshot;
  subscribe(listener: () => void): () => void;
  setSystemAnimations(enabled: boolean): void;
  setAppLimit(limit: number | null): void;
}

export type { PhoneSettingsService } from "./settings-service.ts";

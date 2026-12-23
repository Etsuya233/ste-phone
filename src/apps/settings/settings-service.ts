import { gamePreferences } from "./game-preferences.ts";
import { validateSpeechConnection, type SpeechConnection } from "../../core/speech/public.ts";
import {
  resolveThemeAccent,
  resolveThemeColorScheme,
  type AppearanceSettings,
  type AppearanceSnapshot,
  type ColorScheme,
  type HomeScreenSettings,
  type ModelConnectionsReader,
  type ModelConnectionsSnapshot,
  type ModelPreference,
  type PerformanceSettings,
  type SystemStyle,
  type WallpaperReader,
  type WallpaperSnapshot,
  type WechatPreferences,
} from "./public.ts";
import { appCatalog, defaultHomeLayout } from "../../core/launcher/catalog.ts";
import type { HomeLayout } from "../../core/launcher/catalog.ts";
import { validateModelConnection } from "./model-connections.ts";
import type { ModelConnection } from "./model-connections.ts";
import { migrateData } from "../../core/storage/migrations.ts";
import {
  defaultPerformance,
  phoneSettingsMigrationPlan,
  validateAppearance,
  validateAppLimit,
  validateWechatHistoryLimit,
} from "./settings-migrations.ts";

import type {
  PhoneSettings,
  SettingsStorage,
  StoredAppearance,
  Wallpaper,
  WallpaperImage,
} from "./ports/settings-storage.ts";
export type * from "./ports/settings-storage.ts";
export const defaultSettings: PhoneSettings = {
  version: 9,
  appearance: { deviceModel: "iphone-6s", systemStyle: "classic" },
  performance: defaultPerformance,
  wechatSendMode: "delayed",
  wechatHistoryMessageLimit: 100,
  wallpaper: { kind: "gradient" },
  blur: false,
  modelConnections: [],
  defaultModelConnectionId: null,
  mapModelConnectionId: null,
  homeLayout: defaultHomeLayout,
};
export const wallpaperFormats = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
} as const;
export class PhoneSettingsService {
  private state: PhoneSettings;
  private listeners = new Set<() => void>();
  private storage: SettingsStorage;
  private wallpaperSnapshot!: WallpaperSnapshot;
  private connectionsSnapshot!: ModelConnectionsSnapshot;
  private homeSnapshot!: HomeLayout;
  private appearanceSnapshot!: AppearanceSnapshot;
  readonly appearance: AppearanceSettings = {
    getSnapshot: () => this.appearanceSnapshot,
    subscribe: (listener) => this.subscribe(listener),
    setDisplayMode: (displayMode) => this.saveAppearance({ displayMode }),
    setDeviceModel: (deviceModel) => this.saveAppearance({ deviceModel }),
    setSystemStyle: (systemStyle) => this.saveAppearance({ systemStyle }),
    setColorScheme: (colorScheme: ColorScheme, style?: SystemStyle) => {
      const targetStyle = style ?? this.state.appearance.systemStyle;
      this.saveAppearance({
        colorSchemes: {
          ...this.state.appearance.colorSchemes,
          [targetStyle]: colorScheme,
        },
      });
    },
    setAccentColor: (accentColor: string, style?: SystemStyle) => {
      const targetStyle = style ?? this.state.appearance.systemStyle;
      this.saveAppearance({
        accentColors: {
          ...this.state.appearance.accentColors,
          [targetStyle]: accentColor,
        },
      });
    },
  };
  readonly performance: PerformanceSettings = {
    getSnapshot: () => this.state.performance,
    subscribe: (listener) => this.subscribe(listener),
    setSystemAnimations: (systemAnimations) => {
      this.save({ ...this.state, performance: { ...this.state.performance, systemAnimations } });
    },
    setAppLimit: (appLimit) => {
      validateAppLimit(appLimit);
      this.save({ ...this.state, performance: { ...this.state.performance, appLimit } });
    },
  };
  readonly homeScreen: HomeScreenSettings = {
    getSnapshot: () => this.homeSnapshot,
    subscribe: (listener) => this.subscribe(listener),
    install: (app) => {
      if ([...this.state.homeLayout.grid, ...this.state.homeLayout.dock].includes(app)) {
        throw new Error("应用已安装");
      }
      this.save({
        ...this.state,
        homeLayout: {
          ...this.state.homeLayout,
          grid: [...this.state.homeLayout.grid, app],
        },
      });
    },
    uninstall: (app) => {
      if (!appCatalog[app].removable) {
        throw new Error("此应用不可卸载");
      }
      if (![...this.state.homeLayout.grid, ...this.state.homeLayout.dock].includes(app)) {
        throw new Error("应用未安装");
      }
      this.save({
        ...this.state,
        homeLayout: {
          grid: this.state.homeLayout.grid.filter((id) => id !== app),
          dock: this.state.homeLayout.dock.filter((id) => id !== app),
        },
      });
    },
    move: (app, area, index) => {
      const layout = this.state.homeLayout;
      if (![...layout.grid, ...layout.dock].includes(app)) {
        throw new Error("应用未安装");
      }
      const next = {
        grid: layout.grid.filter((id) => id !== app),
        dock: layout.dock.filter((id) => id !== app),
      };
      if (area === "dock" && next.dock.length === 4) {
        throw new Error("Dock 最多放四个应用");
      }
      if (!Number.isInteger(index) || index < 0 || index > next[area].length) {
        throw new Error("无效的图标位置");
      }
      next[area].splice(index, 0, app);
      this.save({ ...this.state, homeLayout: next });
    },
  };
  readonly wechatPreferences: WechatPreferences = {
    getSnapshot: () => this.state.wechatSendMode,
    getHistoryMessageLimit: () => this.state.wechatHistoryMessageLimit,
    setHistoryMessageLimit: (limit) => {
      validateWechatHistoryLimit(limit);
      this.save({ ...this.state, wechatHistoryMessageLimit: limit });
    },
    subscribe: (listener) => this.subscribe(listener),
    setSendMode: (mode) => {
      if (mode !== "immediate" && mode !== "delayed") {
        throw new Error("不支持的微信发送模式");
      }
      this.save({ ...this.state, wechatSendMode: mode });
    },
  };
  readonly wallpaper: WallpaperReader = {
    getSnapshot: () => this.wallpaperSnapshot,
    subscribe: (listener) => this.subscribe(listener),
  };
  readonly browserModelPreference = this.modelPreference("browserModelConnectionId", "浏览器");
  readonly mapModelPreference = this.modelPreference("mapModelConnectionId", "地图");
  readonly gameModelPreference = gamePreferences(
    this.modelPreference("gameModelConnectionId", "Game Center"),
    () => this.state,
    (settings) => this.save(settings),
  );
  private modelPreference(
    key: "browserModelConnectionId" | "mapModelConnectionId" | "gameModelConnectionId",
    app: string,
  ): ModelPreference {
    return {
      getSnapshot: () => this.state[key] ?? null,
      subscribe: (listener) => this.subscribe(listener),
      select: (id) => {
        if (!this.state.modelConnections.some((connection) => connection.id === id)) {
          throw new Error(app + "模型连接不存在");
        }
        this.save({ ...this.state, [key]: id });
      },
    };
  }
  readonly modelConnections: ModelConnectionsReader = {
    getSnapshot: () => this.connectionsSnapshot,
    subscribe: (listener) => this.subscribe(listener),
    getConnection: (id) => {
      const connection = this.state.modelConnections.find((item) => item.id === id);
      if (!connection) {
        throw new Error("模型连接不存在");
      }
      return { ...connection, customHeaders: { ...connection.customHeaders } };
    },
  };
  constructor(storage: SettingsStorage) {
    this.storage = storage;
    const stored = storage.read();
    if (stored === undefined) {
      this.state = defaultSettings;
    } else {
      const migration = migrateData(stored, phoneSettingsMigrationPlan);
      const settings = migration.data;
      // 应用目录随构建变化；当前 schema 也要清理已移除的图标。
      const grid = settings.homeLayout.grid.filter((id) => Object.hasOwn(appCatalog, id));
      const dock = settings.homeLayout.dock.filter((id) => Object.hasOwn(appCatalog, id));
      const changed =
        grid.length !== settings.homeLayout.grid.length ||
        dock.length !== settings.homeLayout.dock.length;
      this.state = { ...settings, homeLayout: { grid, dock } };
      if (changed || migration.executed.length > 0) {
        storage.save(this.state);
      }
    }
    this.updateSnapshots();
  }
  getState = () => this.state;
  getSpeechConnection = () => {
    switch (this.state.speechProvider) {
      case "ste-voice":
        return this.state.steVoiceSpeechConnection;
      case "elevenlabs":
        return this.state.elevenLabsSpeechConnection;
      default:
        return this.state.speechConnection;
    }
  };

  saveSpeechConnection(connection: SpeechConnection) {
    validateSpeechConnection(connection);
    const next = { ...this.state, speechProvider: connection.provider ?? "openai" };
    switch (connection.provider) {
      case "ste-voice":
        next.steVoiceSpeechConnection = { ...connection };
        break;
      case "elevenlabs":
        next.elevenLabsSpeechConnection = structuredClone(connection);
        break;
      default:
        next.speechConnection = { ...connection };
    }
    this.save(next);
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  listWallpapers = () => this.storage.listWallpapers();
  async uploadWallpaper(image: Blob): Promise<WallpaperImage> {
    if (!Object.hasOwn(wallpaperFormats, image.type)) {
      throw new Error("请选择 PNG、JPEG 或 WebP 图片");
    }
    if (image.size === 0 || image.size > 10 * 1024 * 1024) {
      throw new Error("图片大小需在 10 MB 以内");
    }
    return this.storage.uploadWallpaper(image);
  }
  imageUrl(wallpaper: Wallpaper): string | undefined {
    return wallpaper.kind === "image" ? this.storage.imageUrl(wallpaper.path) : undefined;
  }
  setWallpaper(wallpaper: Wallpaper, blur: boolean) {
    this.save({ ...this.state, wallpaper, blur });
  }
  saveModelConnection(connection: ModelConnection) {
    const validated = validateModelConnection(connection);
    const exists = this.state.modelConnections.some((item) => item.id === validated.id);
    this.save({
      ...this.state,
      modelConnections: exists
        ? this.state.modelConnections.map((item) => (item.id === validated.id ? validated : item))
        : [...this.state.modelConnections, validated],
      defaultModelConnectionId:
        this.state.modelConnections.length === 0
          ? validated.id
          : this.state.defaultModelConnectionId,
    });
  }
  deleteModelConnection(id: string) {
    if (!this.state.modelConnections.some((connection) => connection.id === id)) {
      throw new Error("模型连接不存在");
    }
    this.save({
      ...this.state,
      modelConnections: this.state.modelConnections.filter((connection) => connection.id !== id),
      defaultModelConnectionId:
        this.state.defaultModelConnectionId === id ? null : this.state.defaultModelConnectionId,
    });
  }
  selectDefaultModelConnection(id: string | null) {
    if (id !== null && !this.state.modelConnections.some((connection) => connection.id === id)) {
      throw new Error("模型连接不存在");
    }
    this.save({ ...this.state, defaultModelConnectionId: id });
  }
  defaultModelConnection(): ModelConnection {
    if (this.state.defaultModelConnectionId === null) {
      throw new Error("请先选择默认模型连接");
    }
    const connection = this.state.modelConnections.find(
      (item) => item.id === this.state.defaultModelConnectionId,
    );
    if (!connection) {
      throw new Error("默认模型连接不存在");
    }
    return validateModelConnection(connection);
  }
  private saveAppearance(change: Partial<StoredAppearance>) {
    const appearance: StoredAppearance = { ...this.state.appearance, ...change };
    validateAppearance(appearance);
    this.save({ ...this.state, appearance });
  }
  private updateSnapshots() {
    // 外观订阅不随壁纸或模型编辑产生新快照。
    const {
      displayMode = "auto",
      deviceModel,
      systemStyle,
      colorSchemes,
      accentColors,
    } = this.state.appearance;
    const colorScheme = resolveThemeColorScheme(systemStyle, colorSchemes);
    const accentColor = resolveThemeAccent(systemStyle, accentColors);
    if (
      this.appearanceSnapshot?.displayMode !== displayMode ||
      this.appearanceSnapshot.deviceModel !== deviceModel ||
      this.appearanceSnapshot.systemStyle !== systemStyle ||
      this.appearanceSnapshot.colorScheme !== colorScheme ||
      this.appearanceSnapshot.accentColor !== accentColor
    ) {
      this.appearanceSnapshot = Object.freeze({
        displayMode,
        deviceModel,
        systemStyle,
        colorScheme,
        accentColor,
      });
    }
    this.homeSnapshot = Object.freeze({
      grid: Object.freeze([...this.state.homeLayout.grid]),
      dock: Object.freeze([...this.state.homeLayout.dock]),
    });
    this.wallpaperSnapshot = Object.freeze({
      wallpaper: Object.freeze({ ...this.state.wallpaper }),
      blur: this.state.blur,
      url: this.imageUrl(this.state.wallpaper),
    });
    this.connectionsSnapshot = Object.freeze({
      connections: Object.freeze(
        this.state.modelConnections.map(({ id, name, model }) =>
          Object.freeze({ id, name, model }),
        ),
      ),
      defaultModelConnectionId: this.state.defaultModelConnectionId,
    });
  }
  private save(settings: PhoneSettings) {
    this.storage.save(settings);
    this.state = settings;
    this.updateSnapshots();
    this.listeners.forEach((listener) => listener());
  }
}

export { validateWechatHistoryLimit } from "./settings-migrations.ts";

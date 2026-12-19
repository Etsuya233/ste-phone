import type {
  GameAgentOptions,
  MindReaderChatMode,
  AppearanceSnapshot,
  DisplayMode,
  PerformanceSnapshot,
  WechatSendMode,
} from "../public.ts";
import type { ModelConnection } from "../model-connections.ts";
import type { AppId, HomeLayout } from "../../../core/launcher/catalog.ts";
import type {
  ElevenLabsSpeechConnection,
  OpenAiSpeechConnection,
  SpeechProvider,
  SteVoiceSpeechConnection,
} from "../../../core/speech/public.ts";
export type Wallpaper = { kind: "gradient" } | { kind: "image"; path: string };
export interface PhoneSettings {
  version: 9;
  // 早期 v9 设置未保存显示模式，读取外观时按自动显示。
  appearance: Omit<AppearanceSnapshot, "displayMode"> & { readonly displayMode?: DisplayMode };
  performance: PerformanceSnapshot;
  wechatHistoryMessageLimit: number;
  wechatSendMode: WechatSendMode;
  wallpaper: Wallpaper;
  blur: boolean;
  modelConnections: ModelConnection[];
  defaultModelConnectionId: string | null;
  mapModelConnectionId: string | null;
  browserModelConnectionId?: string;
  gameModelConnectionId?: string;
  gameAgent?: GameAgentOptions;
  gameRequestLimit?: number | null;
  gameModelOverrides?: Partial<Record<AppId, string>>;
  mindReaderStoryTools?: boolean;
  mindReaderChatMode?: MindReaderChatMode;
  gameStoryTools?: boolean;
  homeLayout: HomeLayout;
  speechConnection?: OpenAiSpeechConnection;
  elevenLabsSpeechConnection?: ElevenLabsSpeechConnection;
  steVoiceSpeechConnection?: SteVoiceSpeechConnection;
  speechProvider?: SpeechProvider;
}
export interface PhoneSettingsV8 extends Omit<PhoneSettings, "version" | "performance"> {
  version: 8;
}
export interface PhoneSettingsV7 extends Omit<PhoneSettingsV8, "version" | "mapModelConnectionId"> {
  version: 7;
}
export interface PhoneSettingsV6 extends Omit<PhoneSettingsV7, "version" | "appearance"> {
  version: 6;
}
export interface PhoneSettingsV5 extends Omit<
  PhoneSettingsV6,
  "version" | "wechatHistoryMessageLimit"
> {
  version: 5;
}
export interface PhoneSettingsV4 extends Omit<PhoneSettingsV5, "version" | "wechatSendMode"> {
  version: 4;
}
export interface PhoneSettingsV3 extends Omit<PhoneSettingsV4, "version" | "homeLayout"> {
  version: 3;
}
export interface PhoneSettingsV2 {
  version: 2;
  wallpaper: Wallpaper;
  blur: boolean;
}
export interface LegacyPhoneSettings {
  version: 1;
  wallpaper: { kind: string; url?: string; label?: string };
  blur: boolean;
  savedUrls: string[];
}
export interface WallpaperImage {
  path: string;
  url: string;
}
export interface SettingsStorage {
  read: () =>
    | PhoneSettings
    | PhoneSettingsV8
    | PhoneSettingsV7
    | PhoneSettingsV6
    | PhoneSettingsV5
    | PhoneSettingsV4
    | PhoneSettingsV3
    | PhoneSettingsV2
    | LegacyPhoneSettings
    | undefined;
  save: (settings: PhoneSettings) => void;
  listWallpapers: () => Promise<WallpaperImage[]>;
  uploadWallpaper: (image: Blob) => Promise<WallpaperImage>;
  imageUrl: (path: string) => string;
}

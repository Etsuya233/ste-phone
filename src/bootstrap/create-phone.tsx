import { BrowserConversations } from "../apps/browser/browser-conversations.ts";
import { MindReaderEntry } from "../apps/mind-reader/entry.ts";
import { MindReaderService } from "../apps/mind-reader/game-service.ts";
import type { GameStorage } from "../apps/mind-reader/game-records.ts";
import { CampusService } from "../apps/campus-community/campus-service.ts";
import type { CampusStorage } from "../apps/campus-community/campus-domain.ts";
import { CampusApp } from "../apps/campus-community/ui/campus-app.tsx";
import { MapService } from "../apps/map/map-service.ts";
import { deferredApp } from "../frontend/device/deferred-app.tsx";
import type { MapConversationStorage, MapStorage } from "../apps/map/map.ts";
import { GalleryService } from "../apps/gallery/gallery-service.ts";
import type { PhotoStorage } from "../apps/gallery/photo-storage.ts";
import type { GalleryPublic } from "../apps/gallery/public.ts";
import { GalleryContext } from "../frontend/images/gallery-context.ts";
import { GalleryApp } from "../apps/gallery/ui/gallery-app.tsx";
import { ImagePlaygroundApp } from "../apps/image-playground/ui/image-playground-app.tsx";
import { VoicePlaygroundApp } from "../apps/voice-playground/ui/voice-playground-app.tsx";
import type { SpeechTransport } from "../core/speech/public.ts";
import { ReadAloudController } from "../core/speech/read-aloud.ts";
import { createIndexedDbReadAloudCache } from "../infrastructure/browser/read-aloud-cache.ts";
import type { ImageHub } from "../core/image-hub/public.ts";
import { PhoneSettingsService } from "../apps/settings/settings-service.ts";
import type { SettingsStorage } from "../apps/settings/ports/settings-storage.ts";
import type { ChatBackupStorage } from "../apps/settings/chat-backup.ts";
import { guardChatDataRestore } from "./chat-data-restore.ts";
import { createModelConnectionTest } from "../apps/settings/model-connection-test.ts";
import { SettingsApp } from "../apps/settings/ui/settings-app.tsx";
import { PhoneDataService } from "../apps/data-source/data-service.ts";
import type { DatabaseProvider } from "../apps/data-source/ports/database-provider.ts";
import type { CharacterOverrideStorage } from "../apps/data-source/ports/character-override-storage.ts";
import { DataSourceApp } from "../apps/data-source/ui/data-source-app.tsx";
import { DatabaseWorkspace } from "../apps/database/database-workspace.ts";
import { DatabaseApp } from "../apps/database/ui/database-app.tsx";
import { Stopwatch } from "../apps/stopwatch/ui/stopwatch.tsx";
import { FoundationApp } from "../apps/foundation/ui/foundation-app.tsx";
import { LogsApp } from "../apps/logs/ui/logs-app.tsx";
import type { PhoneLog } from "../apps/logs/public.ts";
import type { AiTransport } from "../core/ai/public.ts";
import type { ChatContext } from "../core/chat/public.ts";
import type { AppDefinition } from "../frontend/device/app-lifecycle.ts";
import type { AppId } from "../frontend/device/app-session.ts";
import type { DataAppPublic } from "../apps/data-source/public.ts";
import { BrowserService } from "../apps/browser/browser-service.ts";
import type { BrowserStorage } from "../apps/browser/browser.ts";
import { BrowserApp } from "../apps/browser/ui/browser-app.tsx";
import { DiaryService } from "../apps/diary/diary-service.ts";
import type { DiaryStorage } from "../apps/diary/ports/diary-storage.ts";
import { DiaryApp } from "../apps/diary/ui/diary-app.tsx";
import { NotesService } from "../apps/notes/notes-service.ts";
import type { NotesStorage } from "../apps/notes/notes.ts";
import type {
  ModelConnectionsReader,
  WallpaperReader,
  HomeScreenSettings,
  AppearanceSettings,
  PerformanceSettings,
} from "../apps/settings/public.ts";
import { AppStore } from "../apps/app-store/ui/app-store.tsx";
import { WechatService } from "../apps/wechat/wechat-service.ts";
import { WechatIntentService } from "../apps/wechat/public.ts";
import type { WechatIntentStorage } from "../apps/wechat/ports/wechat-intent-storage.ts";
import { PhoneContextService } from "../apps/phone-context/public.ts";
import { PhoneContextSettings } from "../apps/phone-context/ui/phone-context-settings.tsx";
import type { PhoneContextStorage } from "../apps/phone-context/ports/context-storage.ts";
import { WechatApp } from "../apps/wechat/ui/wechat-app.tsx";
import type { WechatStorage } from "../apps/wechat/ports/wechat-storage.ts";
import { WechatStickerLibrary } from "../apps/wechat/wechat-sticker-library.ts";
import type { WechatStickerStorage } from "../apps/wechat/wechat-stickers.ts";

const MapApp = deferredApp("地图", async () => (await import("../apps/map/ui/map-app.tsx")).MapApp);
const GameCenterApp = deferredApp(
  "Game Center",
  async () => (await import("../apps/game-center/ui/game-center.tsx")).GameCenterApp,
);
const MindReaderApp = deferredApp(
  "读心术",
  async () => (await import("../apps/mind-reader/ui/mind-reader-app.tsx")).MindReaderApp,
);
const NotesApp = deferredApp(
  "备忘录",
  async () => (await import("../apps/notes/ui/notes-app.tsx")).NotesApp,
);

export interface PhoneRuntime {
  readonly assertAppsIdle?: () => void;
  readonly gallery: GalleryPublic;
  readonly apps: Record<AppId, AppDefinition>;
  readonly wallpaper: WallpaperReader;
  readonly homeScreen: HomeScreenSettings;
  readonly appearance: AppearanceSettings;
  readonly performance: PerformanceSettings;
  readonly modelConnections: ModelConnectionsReader;
  readonly data: DataAppPublic;
  readonly chat: ChatContext;
  readonly diary: DiaryService;
  readonly wechat: WechatService;
  readonly map: MapService;
  readonly phoneContext: PhoneContextService;
  readonly wechatIntents: WechatIntentService;
}

/** 生产和预览共享组装；页面、后台消费者始终使用同一数据所有者。 */
export function createPhone(dependencies: {
  settingsStorage: SettingsStorage;
  chatBackupStorage?: ChatBackupStorage;
  dataProvider: DatabaseProvider;
  characterOverrides: CharacterOverrideStorage;
  matchesMemoryChat: (identity: string | null) => boolean;
  aiTransport: AiTransport;
  chat: ChatContext;
  diaryStorage: DiaryStorage;
  browserStorage: BrowserStorage;
  notesStorage: NotesStorage;
  gameStorage: GameStorage;
  campusStorage: CampusStorage;
  mapStorage: MapStorage;
  mapConversations: MapConversationStorage;
  wechatStorage: WechatStorage;
  phoneContextStorage: PhoneContextStorage;
  wechatIntentStorage: WechatIntentStorage;
  wechatStickerStorage: WechatStickerStorage;
  logs: PhoneLog;
  photoStorage: PhotoStorage;
  imageHub: ImageHub;
  speech: SpeechTransport;
}): PhoneRuntime {
  const gallery = new GalleryService(dependencies.photoStorage, dependencies.imageHub);
  const settings = new PhoneSettingsService(dependencies.settingsStorage);
  const readAloudCache = createIndexedDbReadAloudCache();
  const readAloud = new ReadAloudController(
    dependencies.speech,
    settings.getSpeechConnection,
    readAloudCache,
  );
  dependencies.chat.subscribe(() => readAloud.stop());
  const wechatIntents = new WechatIntentService({
    chat: dependencies.chat,
    storage: dependencies.wechatIntentStorage,
    messageStorage: dependencies.wechatStorage,
  });
  const phoneContext = new PhoneContextService({
    chat: dependencies.chat,
    storage: dependencies.phoneContextStorage,
    sources: [wechatIntents.source],
  });
  const data = new PhoneDataService(
    dependencies.dataProvider,
    dependencies.characterOverrides,
    dependencies.chat,
    dependencies.matchesMemoryChat,
  );
  const database = new DatabaseWorkspace(data);
  const testModelConnection = createModelConnectionTest(dependencies.aiTransport);
  const browser = new BrowserService({
    storage: dependencies.browserStorage,
    conversations: new BrowserConversations(localStorage),
    data,
    chat: dependencies.chat,
    connections: settings.modelConnections,
    transport: dependencies.aiTransport,
  });
  const diary = new DiaryService({
    homeScreen: settings.homeScreen,
    imageHub: dependencies.imageHub,
    storage: dependencies.diaryStorage,
    data,
    chat: dependencies.chat,
    connections: settings.modelConnections,
    transport: dependencies.aiTransport,
  });
  const notes = new NotesService({
    storage: dependencies.notesStorage,
    data,
    connections: settings.modelConnections,
    transport: dependencies.aiTransport,
  });
  const notesQuitGuard = { request: () => true };
  const readerService = new MindReaderService({
    appId: "mind-reader",
    modelPreference: settings.gameModelPreference,
    chat: dependencies.chat,
    data,
    connections: settings.modelConnections,
    transport: dependencies.aiTransport,
    storage: dependencies.gameStorage,
  });
  const reader = new MindReaderEntry(readerService);
  const gameLibrary = [reader];
  const campus = new CampusService({
    imageHub: dependencies.imageHub,
    storage: dependencies.campusStorage,
    data,
    chat: dependencies.chat,
    connections: settings.modelConnections,
    transport: dependencies.aiTransport,
  });
  const stickers = new WechatStickerLibrary(dependencies.wechatStickerStorage);
  const wechat = new WechatService({
    imageHub: dependencies.imageHub,
    stickers,
    preferences: settings.wechatPreferences,
    storage: dependencies.wechatStorage,
    data,
    chat: dependencies.chat,
    connections: settings.modelConnections,
    transport: dependencies.aiTransport,
  });
  const map = new MapService({
    storage: dependencies.mapStorage,
    conversations: dependencies.mapConversations,
    logs: dependencies.logs,
    data,
    chat: dependencies.chat,
    connections: settings.modelConnections,
    modelPreference: settings.mapModelPreference,
    transport: dependencies.aiTransport,
  });
  const chatBackupStorage = guardChatDataRestore(dependencies.chatBackupStorage, {
    wechat,
    map,
    diary,
    browser,
    campus,
    reader: readerService,
  });
  function gameInteractionRunning() {
    const { phase, wakeScheduled } = readerService.getSnapshot();
    return phase === "thinking" || phase === "playing" || wakeScheduled;
  }
  const apps: Record<AppId, AppDefinition> = {
    games: {
      render: ({ active, onHome, onOpen }) => (
        <GalleryContext.Provider value={gallery}>
          <GameCenterApp
            active={active}
            onHome={onHome}
            onOpen={onOpen}
            entries={gameLibrary}
            homeScreen={settings.homeScreen}
            preferences={settings.gameModelPreference}
            connections={settings.modelConnections}
          />
        </GalleryContext.Provider>
      ),
    },
    "mind-reader": {
      render: ({ active, onHome }) => (
        <GalleryContext.Provider value={gallery}>
          <MindReaderApp active={active} onHome={onHome} entry={reader} />
        </GalleryContext.Provider>
      ),
      quitWarning: () => {
        if (!readerService.canQuit()) {
          return "正在保存对局";
        }
        return gameInteractionRunning() ? "对局互动将暂停" : undefined;
      },
      onQuitRequested: () => {
        if (!readerService.canQuit()) {
          return false;
        }
        if (gameInteractionRunning()) {
          readerService.stop();
        }
        return true;
      },
      onQuit: () => reader.quit(),
    },
    map: {
      render: ({ active, onHome }) => (
        <MapApp
          map={map}
          active={active}
          onHome={onHome}
          connections={settings.modelConnections}
          modelPreference={settings.mapModelPreference}
        />
      ),
      quitWarning: () => (map.getSnapshot().status === "generating" ? "正在生成地图" : undefined),
      onQuit: () => map.cancel(),
    },
    gallery: {
      render: ({ active, onHome, onOpen }) => (
        <GalleryContext.Provider value={gallery}>
          <GalleryApp active={active} gallery={gallery} onHome={onHome} onOpen={onOpen} />
        </GalleryContext.Provider>
      ),
    },
    "image-playground": {
      render: ({ active, onHome, onOpen }) => (
        <GalleryContext.Provider value={gallery}>
          <ImagePlaygroundApp
            active={active}
            hub={dependencies.imageHub}
            onHome={onHome}
            onOpen={onOpen}
          />
        </GalleryContext.Provider>
      ),
    },
    "voice-playground": {
      render: ({ active, onHome, onOpen }) => (
        <VoicePlaygroundApp
          active={active}
          settings={settings}
          transport={dependencies.speech}
          onHome={onHome}
          onSettings={() => onOpen("settings")}
        />
      ),
    },
    wechat: {
      render: ({ active, onHome }) => (
        <GalleryContext.Provider value={gallery}>
          <WechatApp
            readAloud={readAloud}
            intents={wechatIntents}
            preferences={settings.wechatPreferences}
            active={active}
            wechat={wechat}
            stickers={stickers}
            onHome={onHome}
          />
        </GalleryContext.Provider>
      ),
      quitWarning: () => {
        const { reply, momentGeneration } = wechat.getSnapshot();
        if (reply.status === "running") {
          return "正在生成回复";
        }
        if (momentGeneration.status === "running") {
          return "正在生成朋友圈内容";
        }
      },
      onQuit: () => wechat.cancel(),
    },
    "campus-community": {
      render: ({ active, onHome }) => (
        <GalleryContext.Provider value={gallery}>
          <CampusApp service={campus} active={active} onHome={onHome} />
        </GalleryContext.Provider>
      ),
      onQuitRequested: () => {
        if (!campus.canQuit()) {
          return false;
        }
        campus.stop();
        return true;
      },
      quitWarning: () => (campus.getSnapshot().phase !== "idle" ? "任务进行中" : undefined),
      onQuit: () => campus.quit(),
    },
    browser: {
      render: ({ active, onHome, onOpen }) => (
        <BrowserApp
          service={browser}
          active={active}
          onHome={onHome}
          models={{
            connections: settings.modelConnections,
            preference: settings.browserModelPreference,
            onSettings: () => onOpen("settings"),
          }}
        />
      ),
      quitWarning: () => {
        const { generation, drafts } = browser.getSnapshot();
        if (generation) {
          return "正在生成作品";
        }
        if (drafts.size) {
          return "有作品草稿";
        }
      },
      onQuit: browser.stop,
    },
    diary: {
      render: ({ active, onHome }) => (
        <GalleryContext.Provider value={gallery}>
          <DiaryApp active={active} diary={diary} readAloud={readAloud} onHome={onHome} />
        </GalleryContext.Provider>
      ),
      quitWarning: () => {
        const { generation } = diary.getSnapshot();
        if (generation.status === "generating") {
          return "正在写日记";
        }
        if (generation.status === "save-error") {
          return "有未保存的日记";
        }
      },
      onQuit: () => diary.quit(),
    },
    notes: {
      render: ({ active, onHome, onOpen }) => (
        <NotesApp
          active={active}
          notes={notes}
          gallery={gallery}
          onHome={onHome}
          onOpen={onOpen}
          quitGuard={notesQuitGuard}
        />
      ),
      onQuitRequested: () => notesQuitGuard.request(),
    },
    "app-store": {
      render: ({ active, onHome, onOpen }) => (
        <AppStore
          active={active}
          homeScreen={settings.homeScreen}
          onHome={onHome}
          onOpen={onOpen}
        />
      ),
    },
    settings: {
      render: ({ active, onHome }) => (
        <SettingsApp
          renderPhoneContext={(props) => <PhoneContextSettings service={phoneContext} {...props} />}
          active={active}
          settings={settings}
          chat={dependencies.chat}
          chatBackupStorage={chatBackupStorage}
          testModelConnection={testModelConnection}
          speech={dependencies.speech}
          readAloudCache={readAloudCache}
          onHome={onHome}
        />
      ),
    },
    "data-source": {
      render: ({ active, onHome }) => (
        <GalleryContext.Provider value={gallery}>
          <DataSourceApp active={active} source={data} onHome={onHome} />
        </GalleryContext.Provider>
      ),
    },
    logs: {
      render: ({ active, onHome }) => (
        <LogsApp active={active} logs={dependencies.logs} onHome={onHome} />
      ),
    },
    database: {
      render: ({ active, onHome }) => (
        <DatabaseApp active={active} database={database} onHome={onHome} />
      ),
    },
    stopwatch: {
      render: ({ active, onHome }) => <Stopwatch active={active} onExit={onHome} />,
    },
    foundation: {
      render: ({ active, onHome }) => <FoundationApp active={active} onHome={onHome} />,
    },
  };
  return {
    assertAppsIdle: chatBackupStorage?.assertAppsIdle,
    gallery,
    apps,
    wallpaper: settings.wallpaper,
    homeScreen: settings.homeScreen,
    appearance: settings.appearance,
    performance: settings.performance,
    modelConnections: settings.modelConnections,
    data,
    chat: dependencies.chat,
    diary,
    wechat,
    map,
    phoneContext,
    wechatIntents,
  };
}

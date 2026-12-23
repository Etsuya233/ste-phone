import { resolveDeviceModel } from "./public.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {
  defaultElevenLabsSpeechConnection,
  defaultSpeechConnection,
  defaultSteVoiceSpeechConnection,
} from "../../core/speech/public.ts";
import { defaultSettings, PhoneSettingsService } from "./settings-service.ts";
import type {
  LegacyPhoneSettings,
  PhoneSettings,
  PhoneSettingsV2,
  SettingsStorage,
} from "./settings-service.ts";
import type { ModelConnection } from "./model-connections.ts";
const image = {
  path: "/user/images/ste-phone-wallpapers/a.png",
  url: "/user/images/ste-phone-wallpapers/a.png",
};
const library = {
  listWallpapers: async () => [image],
  uploadWallpaper: async () => image,
  imageUrl: (path: string) => path,
};
const legacyHomeLayout = {
  grid: [
    "diary",
    "wechat",
    "database",
    "data-source",
    "logs",
    "foundation",
    "settings",
    "app-store",
    "gallery",
    "image-playground",
  ],
  dock: ["stopwatch"],
};

test("switching the active speech service preserves all connections including legacy OpenAI settings", () => {
  const openAi = {
    ...defaultSpeechConnection,
    endpoint: "https://example.test/speech",
    apiKey: "openai-test-key",
  };
  const elevenLabs = {
    ...defaultElevenLabsSpeechConnection,
    apiKey: "eleven-test-key",
    voice: "saved-voice",
  };
  let stored: PhoneSettings = { ...defaultSettings, speechConnection: openAi };
  const storage: SettingsStorage = {
    ...library,
    read: () => structuredClone(stored),
    save: (value) => {
      stored = structuredClone(value);
    },
  };
  const service = new PhoneSettingsService(storage);
  assert.deepEqual(service.getSpeechConnection(), openAi);
  service.saveSpeechConnection(elevenLabs);
  assert.deepEqual(new PhoneSettingsService(storage).getSpeechConnection(), elevenLabs);
  assert.deepEqual(stored.speechConnection, openAi);
  const steVoice = { ...defaultSteVoiceSpeechConnection, playbackRate: 1.25 };
  service.saveSpeechConnection(steVoice);
  assert.deepEqual(new PhoneSettingsService(storage).getSpeechConnection(), steVoice);
  assert.deepEqual(stored.elevenLabsSpeechConnection, elevenLabs);
  service.saveSpeechConnection(openAi);
  assert.deepEqual(new PhoneSettingsService(storage).getSpeechConnection(), openAi);
  assert.deepEqual(stored.elevenLabsSpeechConnection, elevenLabs);
  assert.deepEqual(stored.steVoiceSpeechConnection, steVoice);
});
test("setting an uploaded wallpaper saves only the selected path and blur, and reconstructs a session", () => {
  let stored: PhoneSettings | undefined;
  let notifications = 0;
  const storage: SettingsStorage = {
    ...library,
    read: () => stored,
    save: (value) => {
      stored = value;
    },
  };
  const service = new PhoneSettingsService(storage);
  const unsubscribe = service.subscribe(() => {
    assert.equal(service.getState(), stored);
    notifications++;
  });
  service.setWallpaper({ kind: "image", path: image.path }, true);
  assert.equal(notifications, 1);
  assert.deepEqual(new PhoneSettingsService(storage).getState(), service.getState());
  assert.equal(service.imageUrl(service.getState().wallpaper), image.url);
  unsubscribe();
  service.setWallpaper(defaultSettings.wallpaper, defaultSettings.blur);
  assert.equal(notifications, 1);
});
test("version 1 migration discards host backgrounds and external URLs while preserving blur", () => {
  for (const url of ["https://example.com/external.png", "/backgrounds/old.jpg"]) {
    const legacy: LegacyPhoneSettings = {
      version: 1,
      wallpaper: { kind: "image", url, label: "old" },
      blur: true,
      savedUrls: [url],
    };
    let stored: PhoneSettings | LegacyPhoneSettings = legacy;
    const service = new PhoneSettingsService({
      ...library,
      read: () => stored,
      save: (value) => {
        stored = value;
      },
    });
    assert.deepEqual(service.getState(), {
      ...defaultSettings,
      appearance: { deviceModel: "iphone-6s", systemStyle: "classic" },
      homeLayout: legacyHomeLayout,
      wallpaper: { kind: "gradient" },
      blur: true,
      modelConnections: [],
      defaultModelConnectionId: null,
    });
    assert.deepEqual(stored, service.getState());
    assert.equal("savedUrls" in stored, false);
  }
});
test("failed save or upload leaves the currently applied wallpaper and subscribers unchanged", async () => {
  const service = new PhoneSettingsService({
    ...library,
    read: () => undefined,
    save: () => {
      throw new Error("storage denied");
    },
    uploadWallpaper: async () => {
      throw new Error("upload rejected");
    },
  });
  let notified = false;
  service.subscribe(() => {
    notified = true;
  });
  assert.throws(() => service.setWallpaper(defaultSettings.wallpaper, true), /storage denied/);
  await assert.rejects(
    service.uploadWallpaper(new Blob(["png"], { type: "image/png" })),
    /upload rejected/,
  );
  assert.equal(service.getState().blur, false);
  assert.equal(notified, false);
});
test("upload only accepts nonempty PNG, JPEG and WebP files within 10 MB", async () => {
  let uploads = 0;
  const service = new PhoneSettingsService({
    ...library,
    read: () => undefined,
    save: () => {},
    uploadWallpaper: async () => {
      uploads++;
      return image;
    },
  });
  for (const blob of [
    new Blob(["text"], { type: "text/plain" }),
    new Blob([], { type: "image/png" }),
    new Blob([new Uint8Array(10 * 1024 * 1024 + 1)], { type: "image/webp" }),
  ]) {
    await assert.rejects(service.uploadWallpaper(blob));
  }
  assert.equal(uploads, 0);
  for (const type of ["image/png", "image/jpeg", "image/webp"]) {
    assert.deepEqual(await service.uploadWallpaper(new Blob(["image"], { type })), image);
  }
  assert.equal(uploads, 3);
});

const connection: ModelConnection = {
  id: "first",
  name: "本地模型",
  baseUrl: "http://127.0.0.1:8080/v1",
  apiKey: "",
  model: "test-model",
  customHeaders: { "X-Request-Tag": "phone" },
};

test("会话标识配置随连接恢复，切换到关闭后移除专用头名", () => {
  let stored: PhoneSettings | undefined;
  const storage: SettingsStorage = {
    ...library,
    read: () => stored,
    save: (value) => {
      stored = value;
    },
  };
  const settings = new PhoneSettingsService(storage);
  settings.saveModelConnection({ ...connection, sessionMode: "custom", sessionHeader: " X-Chat " });
  const restored = new PhoneSettingsService(storage);
  const copy = restored.modelConnections.getConnection(connection.id);
  assert.equal(copy.sessionHeader, "X-Chat");
  assert.equal(copy.sessionMode, "custom");
  restored.saveModelConnection({ ...restored.defaultModelConnection(), sessionMode: "off" });
  const disabled = new PhoneSettingsService(storage).defaultModelConnection();
  assert.equal(disabled.sessionMode, "off");
  assert.equal(disabled.sessionHeader, undefined);
});

test("version 2 migration preserves wallpaper and starts without connections", () => {
  let stored: PhoneSettingsV2 | PhoneSettings = {
    version: 2,
    wallpaper: { kind: "image", path: image.path },
    blur: true,
  };
  const service = new PhoneSettingsService({
    ...library,
    read: () => stored,
    save: (settings) => {
      stored = settings;
    },
  });
  assert.deepEqual(service.getState(), {
    ...defaultSettings,
    appearance: { deviceModel: "iphone-6s", systemStyle: "classic" },
    homeLayout: legacyHomeLayout,
    wallpaper: { kind: "image", path: image.path },
    blur: true,
  });
  assert.equal(stored, service.getState());
  assert.throws(() => service.defaultModelConnection(), /请先选择默认模型连接/);
});

test("connection edits and wallpaper updates preserve each other's current settings", () => {
  let stored: PhoneSettings | undefined;
  const storage: SettingsStorage = {
    ...library,
    read: () => stored,
    save: (settings) => {
      stored = settings;
    },
  };
  const service = new PhoneSettingsService(storage);
  service.saveModelConnection(connection);
  assert.equal(service.getState().defaultModelConnectionId, connection.id);
  service.setWallpaper({ kind: "image", path: image.path }, true);
  service.saveModelConnection({ ...connection, name: "新名称", model: "new-model" });
  assert.equal(service.getState().wallpaper.kind, "image");
  assert.equal(service.getState().blur, true);
  assert.equal(service.defaultModelConnection().model, "new-model");
  assert.equal(service.getState().modelConnections.length, 1);
  assert.deepEqual(new PhoneSettingsService(storage).getState(), service.getState());
});

test("default selection is explicit after the first connection and deleting it clears the choice", () => {
  const service = new PhoneSettingsService({ ...library, read: () => undefined, save: () => {} });
  service.saveModelConnection(connection);
  service.saveModelConnection({ ...connection, id: "second", model: "second-model" });
  assert.equal(service.defaultModelConnection().id, "first");
  service.selectDefaultModelConnection("second");
  assert.equal(service.defaultModelConnection().model, "second-model");
  service.deleteModelConnection("second");
  assert.equal(service.getState().defaultModelConnectionId, null);
  assert.throws(() => service.defaultModelConnection(), /请先选择默认模型连接/);
  service.saveModelConnection({ ...connection, id: "third" });
  assert.equal(service.getState().defaultModelConnectionId, null);
  service.selectDefaultModelConnection("first");
  service.selectDefaultModelConnection(null);
  assert.equal(service.getState().defaultModelConnectionId, null);
  assert.throws(() => service.selectDefaultModelConnection("missing"), /模型连接不存在/);
  assert.throws(() => service.deleteModelConnection("missing"), /模型连接不存在/);
});

test("saved and default connection headers are copied for independent runs", () => {
  const service = new PhoneSettingsService({ ...library, read: () => undefined, save: () => {} });
  const draft = { ...connection, customHeaders: { "X-Request-Tag": "original" } };
  service.saveModelConnection(draft);
  draft.customHeaders["X-Request-Tag"] = "draft-change";
  const firstRun = service.defaultModelConnection();
  assert.equal(firstRun.customHeaders["X-Request-Tag"], "original");
  service.saveModelConnection({ ...connection, customHeaders: { "X-Request-Tag": "edited" } });
  assert.equal(firstRun.customHeaders["X-Request-Tag"], "original");
  firstRun.customHeaders["X-Request-Tag"] = "run-change";
  assert.equal(service.defaultModelConnection().customHeaders["X-Request-Tag"], "edited");
});

test("invalid connections and failed saves leave settings and subscribers unchanged", () => {
  const service = new PhoneSettingsService({ ...library, read: () => undefined, save: () => {} });
  let notifications = 0;
  service.subscribe(() => notifications++);
  assert.throws(() => service.saveModelConnection({ ...connection, model: " " }), /模型名称/);
  assert.deepEqual(service.getState(), defaultSettings);
  assert.equal(notifications, 0);
  const failing = new PhoneSettingsService({
    ...library,
    read: () => undefined,
    save: () => {
      throw new Error("settings denied");
    },
  });
  assert.throws(() => failing.saveModelConnection(connection), /settings denied/);
  assert.deepEqual(failing.getState(), defaultSettings);
});

test("public readers are stable and credential copies cannot change settings", () => {
  const service = new PhoneSettingsService({ ...library, read: () => undefined, save: () => {} });
  const wallpaper = service.wallpaper.getSnapshot();
  assert.equal(service.wallpaper.getSnapshot(), wallpaper);
  service.setWallpaper({ kind: "image", path: image.path }, true);
  assert.deepEqual(service.wallpaper.getSnapshot(), {
    wallpaper: { kind: "image", path: image.path },
    blur: true,
    url: image.url,
  });
  const connection: ModelConnection = {
    id: "public",
    name: "Public",
    model: "text",
    baseUrl: "https://example.com/v1",
    apiKey: "private",
    customHeaders: { Authorization: "private-header" },
  };
  service.saveModelConnection(connection);
  const summary = service.modelConnections.getSnapshot();
  assert.equal(service.modelConnections.getSnapshot(), summary);
  assert.deepEqual(summary.connections, [{ id: "public", name: "Public", model: "text" }]);
  const copy = service.modelConnections.getConnection("public");
  (copy.customHeaders as Record<string, string>).Authorization = "modified";
  assert.equal(
    service.modelConnections.getConnection("public").customHeaders.Authorization,
    "private-header",
  );
  service.deleteModelConnection("public");
  assert.equal(copy.apiKey, "private");
  assert.equal(summary.connections.length, 1);
  assert.throws(() => service.modelConnections.getConnection("public"), /不存在/);
});

test("v4 settings migrate to delayed sending and the preference survives unrelated edits", () => {
  const legacy = { ...defaultSettings };
  Reflect.deleteProperty(legacy, "wechatSendMode");
  let stored: ReturnType<SettingsStorage["read"]> = { ...legacy, version: 4 };
  const storage: SettingsStorage = {
    ...library,
    read: () => stored,
    save: (value) => {
      stored = value;
    },
  };
  const service = new PhoneSettingsService(storage);
  assert.equal(service.wechatPreferences.getSnapshot(), "delayed");
  service.wechatPreferences.setSendMode("immediate");
  service.setWallpaper({ kind: "gradient" }, true);
  service.saveModelConnection(connection);
  assert.equal(new PhoneSettingsService(storage).wechatPreferences.getSnapshot(), "immediate");
  assert.equal(service.getState().version, 9);
});

test("history limit defaults to 100, migrates v5 and retains valid shared settings", () => {
  assert.equal(
    new PhoneSettingsService({
      ...library,
      read: () => undefined,
      save: () => {},
    }).wechatPreferences.getHistoryMessageLimit(),
    100,
  );
  const { wechatHistoryMessageLimit: _oldLimit, ...previous } = defaultSettings;
  void _oldLimit;
  let stored: ReturnType<SettingsStorage["read"]> = {
    ...previous,
    version: 5,
    blur: true,
    wechatSendMode: "immediate",
  };
  const storage: SettingsStorage = {
    ...library,
    read: () => stored,
    save: (value) => {
      stored = value;
    },
  };
  const service = new PhoneSettingsService(storage);
  assert.equal(service.wechatPreferences.getHistoryMessageLimit(), 100);
  assert.equal(service.getState().blur, true);
  assert.equal(service.wechatPreferences.getSnapshot(), "immediate");
  for (const limit of [30, 100, 200]) {
    service.wechatPreferences.setHistoryMessageLimit(limit);
    assert.equal(
      new PhoneSettingsService(storage).wechatPreferences.getHistoryMessageLimit(),
      limit,
    );
  }
});

test("invalid or failed history settings do not replace saved state; malformed v6 fails", () => {
  const service = new PhoneSettingsService({
    ...library,
    read: () => undefined,
    save: () => {
      throw new Error("storage denied");
    },
  });
  for (const limit of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => service.wechatPreferences.setHistoryMessageLimit(limit), /正安全整数/);
    assert.throws(
      () =>
        new PhoneSettingsService({
          ...library,
          read: () => ({ ...defaultSettings, wechatHistoryMessageLimit: limit }),
          save: () => {},
        }),
      /正安全整数/,
    );
  }
  const damaged = { ...defaultSettings };
  Reflect.deleteProperty(damaged, "wechatHistoryMessageLimit");
  assert.throws(
    () => new PhoneSettingsService({ ...library, read: () => damaged, save: () => {} }),
    /正安全整数/,
  );
  assert.throws(() => service.wechatPreferences.setHistoryMessageLimit(200), /storage denied/);
  assert.equal(service.wechatPreferences.getHistoryMessageLimit(), 100);
});

test("appearance choices combine independently, persist and keep snapshots stable across unrelated edits", () => {
  let stored: PhoneSettings | undefined;
  const storage: SettingsStorage = {
    ...library,
    read: () => stored,
    save: (value) => {
      stored = value;
    },
  };
  const service = new PhoneSettingsService(storage);
  const initial = service.appearance.getSnapshot();
  assert.equal(initial.displayMode, "auto");
  service.setWallpaper({ kind: "gradient" }, true);
  assert.equal(service.appearance.getSnapshot(), initial);
  service.appearance.setDisplayMode("device");
  assert.deepEqual(service.appearance.getSnapshot(), { ...initial, displayMode: "device" });
  service.appearance.setDeviceModel("iphone-17");
  assert.deepEqual(service.appearance.getSnapshot(), {
    displayMode: "device",
    deviceModel: "iphone-17",
    systemStyle: "classic",
    colorScheme: "light",
    accentColor: null,
  });
  service.appearance.setSystemStyle("ios26");
  service.appearance.setDeviceModel("iphone-6s");
  assert.deepEqual(service.appearance.getSnapshot(), {
    displayMode: "device",
    deviceModel: "iphone-6s",
    systemStyle: "ios26",
    colorScheme: "light",
    accentColor: null,
  });
  service.appearance.setDisplayMode("fullscreen");
  service.appearance.setSystemStyle("material3");
  assert.deepEqual(new PhoneSettingsService(storage).appearance.getSnapshot(), {
    displayMode: "fullscreen",
    deviceModel: "iphone-6s",
    systemStyle: "material3",
    colorScheme: "light",
    accentColor: "mint",
  });
  service.appearance.setColorScheme("dark");
  service.appearance.setAccentColor("violet");
  assert.deepEqual(new PhoneSettingsService(storage).appearance.getSnapshot(), {
    displayMode: "fullscreen",
    deviceModel: "iphone-6s",
    systemStyle: "material3",
    colorScheme: "dark",
    accentColor: "violet",
  });
  service.appearance.setDisplayMode("auto");
  service.appearance.setDeviceModel("iphone-17");
  assert.deepEqual(service.appearance.getSnapshot(), {
    displayMode: "auto",
    deviceModel: "iphone-17",
    systemStyle: "material3",
    colorScheme: "dark",
    accentColor: "violet",
  });
  service.appearance.setSystemStyle("ios6");
  assert.deepEqual(new PhoneSettingsService(storage).appearance.getSnapshot(), {
    displayMode: "auto",
    deviceModel: "iphone-17",
    systemStyle: "ios6",
    colorScheme: "light",
    accentColor: null,
  });
  service.appearance.setSystemStyle("aero");
  assert.deepEqual(new PhoneSettingsService(storage).appearance.getSnapshot(), {
    displayMode: "auto",
    deviceModel: "iphone-17",
    systemStyle: "aero",
    colorScheme: "light",
    accentColor: null,
  });
  service.appearance.setSystemStyle("dark");
  assert.deepEqual(new PhoneSettingsService(storage).appearance.getSnapshot(), {
    displayMode: "auto",
    deviceModel: "iphone-17",
    systemStyle: "dark",
    colorScheme: "dark",
    accentColor: null,
  });
  service.appearance.setSystemStyle("metro");
  assert.deepEqual(new PhoneSettingsService(storage).appearance.getSnapshot(), {
    displayMode: "auto",
    deviceModel: "iphone-17",
    systemStyle: "metro",
    colorScheme: "dark",
    accentColor: "cobalt",
  });
  service.appearance.setColorScheme("light");
  service.appearance.setAccentColor("magenta");
  assert.deepEqual(new PhoneSettingsService(storage).appearance.getSnapshot(), {
    displayMode: "auto",
    deviceModel: "iphone-17",
    systemStyle: "metro",
    colorScheme: "light",
    accentColor: "magenta",
  });
  // Switching back to Material 3 preserves its own independent scheme & accent.
  service.appearance.setSystemStyle("material3");
  assert.deepEqual(new PhoneSettingsService(storage).appearance.getSnapshot(), {
    displayMode: "auto",
    deviceModel: "iphone-17",
    systemStyle: "material3",
    colorScheme: "dark",
    accentColor: "violet",
  });
  service.appearance.setSystemStyle("nothing");
  assert.deepEqual(new PhoneSettingsService(storage).appearance.getSnapshot(), {
    displayMode: "auto",
    deviceModel: "iphone-17",
    systemStyle: "nothing",
    colorScheme: "dark",
    accentColor: null,
  });

  assert.deepEqual(
    new PhoneSettingsService(storage).appearance.getSnapshot(),
    service.appearance.getSnapshot(),
  );
});

test("appearance rejects unsupported color schemes or accents without mutating state", () => {
  let saves = 0;
  const service = new PhoneSettingsService({
    ...library,
    read: () => undefined,
    save: () => {
      saves++;
    },
  });
  assert.throws(() => service.appearance.setColorScheme("dark"), /不支持的明暗外观设置/);
  assert.throws(() => service.appearance.setAccentColor("mint"), /不支持的主题色/);
  service.appearance.setSystemStyle("material3");
  assert.throws(() => service.appearance.setAccentColor("cobalt"), /不支持的主题色/);
  service.appearance.setSystemStyle("metro");
  assert.throws(() => service.appearance.setAccentColor("mint"), /不支持的主题色/);
  assert.equal(saves, 2);
});

test("failed appearance saves retain the applied choices and do not notify subscribers", () => {
  const service = new PhoneSettingsService({
    ...library,
    read: () => undefined,
    save: () => {
      throw new Error("storage denied");
    },
  });
  const initial = service.appearance.getSnapshot();
  let notifications = 0;
  service.appearance.subscribe(() => notifications++);
  assert.throws(() => service.appearance.setDisplayMode("device"), /storage denied/);
  assert.throws(() => service.appearance.setDeviceModel("iphone-17"), /storage denied/);
  assert.throws(() => service.appearance.setSystemStyle("material3"), /storage denied/);
  assert.equal(service.appearance.getSnapshot(), initial);
  assert.equal(notifications, 0);
});

test("v6 settings preserve their content and migrate to the classic phone appearance", () => {
  const { appearance: _appearance, ...previous } = defaultSettings;
  void _appearance;
  const old = { ...previous, version: 6 as const, blur: true, wechatHistoryMessageLimit: 42 };
  const service = new PhoneSettingsService({ ...library, read: () => old, save: () => {} });
  assert.deepEqual(service.appearance.getSnapshot(), {
    displayMode: "auto",
    deviceModel: "iphone-6s",
    systemStyle: "classic",
    colorScheme: "light",
    accentColor: null,
  });
  assert.equal(service.getState().wechatHistoryMessageLimit, 42);
  assert.equal(service.getState().blur, true);
});

test("v8 settings default to disabled animations and unlimited apps, then persist both changes", () => {
  const { performance: _performance, ...previous } = defaultSettings;
  void _performance;
  let stored: ReturnType<SettingsStorage["read"]> = { ...previous, version: 8, blur: true };
  const storage: SettingsStorage = {
    ...library,
    read: () => stored,
    save: (value) => {
      stored = value;
    },
  };
  const service = new PhoneSettingsService(storage);
  const { performance } = service;
  const initial = performance.getSnapshot();
  assert.deepEqual(initial, { systemAnimations: false, appLimit: null });
  assert.equal(storage.read()?.version, 9);
  assert.equal(service.getState().blur, true);

  service.setWallpaper({ kind: "gradient" }, false);
  assert.equal(performance.getSnapshot(), initial);
  performance.setSystemAnimations(true);
  performance.setAppLimit(1);
  assert.deepEqual(new PhoneSettingsService(storage).performance.getSnapshot(), {
    systemAnimations: true,
    appLimit: 1,
  });

  for (const invalid of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => performance.setAppLimit(invalid), /大于或等于 1 的整数/);
  }
  assert.equal(performance.getSnapshot().appLimit, 1);
  performance.setAppLimit(null);
  assert.deepEqual(new PhoneSettingsService(storage).performance.getSnapshot(), {
    systemAnimations: true,
    appLimit: null,
  });
});

test("map model migration and selection are independent of the default model", () => {
  const { mapModelConnectionId, ...prior } = defaultSettings;
  assert.equal(mapModelConnectionId, null);
  let stored: ReturnType<SettingsStorage["read"]> = {
    ...prior,
    version: 7,
    modelConnections: [connection, { ...connection, id: "map-only" }],
    defaultModelConnectionId: connection.id,
  };
  const storage: SettingsStorage = {
    ...library,
    read: () => stored,
    save: (settings) => {
      stored = settings;
    },
  };
  const service = new PhoneSettingsService(storage);
  assert.equal(stored.version, 9);
  assert.equal(service.mapModelPreference.getSnapshot(), null);
  service.mapModelPreference.select("map-only");
  assert.equal(service.defaultModelConnection().id, connection.id);
  assert.equal(new PhoneSettingsService(storage).mapModelPreference.getSnapshot(), "map-only");
  service.deleteModelConnection("map-only");
  const refreshed = new PhoneSettingsService(storage);
  assert.equal(refreshed.mapModelPreference.getSnapshot(), "map-only");
  assert.throws(() => refreshed.mapModelPreference.select("map-only"), /连接不存在/);
  assert.equal(refreshed.defaultModelConnection().id, connection.id);
});

test("failed map model selection preserves the previously persisted choice", () => {
  let fail = false;
  let stored: PhoneSettings = {
    ...defaultSettings,
    modelConnections: [connection, { ...connection, id: "map-only" }],
    mapModelConnectionId: connection.id,
  };
  const service = new PhoneSettingsService({
    ...library,
    read: () => stored,
    save: (settings) => {
      if (fail) {
        throw new Error("storage denied");
      }
      stored = settings;
    },
  });
  let notifications = 0;
  service.mapModelPreference.subscribe(() => notifications++);
  fail = true;
  assert.throws(() => service.mapModelPreference.select("map-only"), /storage denied/);
  assert.equal(service.mapModelPreference.getSnapshot(), connection.id);
  assert.equal(stored.mapModelConnectionId, connection.id);
  assert.equal(notifications, 0);
});

test("读心术首次默认立即打断，重新打开后沿用上次选择的聊天模式", () => {
  let stored = defaultSettings;
  const storage: SettingsStorage = {
    ...library,
    read: () => stored,
    save: (settings) => {
      stored = settings;
    },
  };
  const first = new PhoneSettingsService(storage).gameModelPreference;
  assert.equal(first.mindReaderChatMode(), "interrupt");
  first.setMindReaderChatMode("steer");
  const restored = new PhoneSettingsService(storage).gameModelPreference;
  assert.equal(restored.mindReaderChatMode(), "steer");
  restored.setMindReaderChatMode("interrupt");
  assert.equal(
    new PhoneSettingsService(storage).gameModelPreference.mindReaderChatMode(),
    "interrupt",
  );
});

test("browser and games remember their own connections independently of the default and map", () => {
  let stored: PhoneSettings = {
    ...defaultSettings,
    modelConnections: [connection, { ...connection, id: "browser-only" }],
    defaultModelConnectionId: connection.id,
    mapModelConnectionId: connection.id,
  };
  const storage: SettingsStorage = {
    ...library,
    read: () => stored,
    save: (settings) => {
      stored = settings;
    },
  };
  const service = new PhoneSettingsService(storage);
  assert.equal(service.gameModelPreference.getSnapshot(), null);
  service.saveModelConnection({ ...connection, id: "games-only" });
  service.gameModelPreference.select("games-only");
  assert.equal(service.gameModelPreference.getOverride("mind-reader"), null);
  service.gameModelPreference.setOverride("mind-reader", connection.id);
  service.gameModelPreference.setMindReaderStoryTools(false);
  const restored = new PhoneSettingsService(storage).gameModelPreference;
  assert.equal(restored.getSnapshot(), "games-only");
  assert.equal(restored.getOverride("mind-reader"), connection.id);
  assert.equal(restored.mindReaderStoryTools(), false);
  service.gameModelPreference.setOverride("mind-reader", null);
  assert.equal(
    new PhoneSettingsService(storage).gameModelPreference.getOverride("mind-reader"),
    null,
  );
  const legacy = new PhoneSettingsService({
    ...storage,
    read: () => ({
      ...stored,
      mindReaderStoryTools: undefined,
      gameStoryTools: false,
      gameRequestLimit: 6,
    }),
  }).gameModelPreference;
  assert.equal(legacy.getAgentOptions().requestLimit, 6);
  assert.equal(legacy.mindReaderStoryTools(), false);
  const preferences = service.gameModelPreference;
  assert.deepEqual(preferences.getAgentOptions(), {
    requestLimit: null,
    maxTokens: null,
    retries: 3,
    retrySeconds: 2,
  });
  assert.throws(() => preferences.setAgentOptions({ requestLimit: 0 }), /正整数/);
  assert.throws(() => preferences.setAgentOptions({ maxTokens: 0 }), /正整数/);
  assert.throws(() => preferences.setAgentOptions({ retries: -1 }), /非负整数/);
  preferences.setAgentOptions({
    requestLimit: 15,
    maxTokens: 32768,
    retrySeconds: 0.5,
    retries: 0,
  });
  assert.deepEqual(
    new PhoneSettingsService(storage).gameModelPreference.getAgentOptions(),
    preferences.getAgentOptions(),
  );
  preferences.setAgentOptions({ requestLimit: null });
  assert.equal(
    new PhoneSettingsService(storage).gameModelPreference.getAgentOptions().requestLimit,
    null,
  );
  assert.equal(service.browserModelPreference.getSnapshot(), null);
  service.browserModelPreference.select("browser-only");
  assert.equal(
    new PhoneSettingsService(storage).browserModelPreference.getSnapshot(),
    "browser-only",
  );
  assert.equal(service.defaultModelConnection().id, connection.id);
  assert.equal(service.mapModelPreference.getSnapshot(), connection.id);
  assert.equal(new PhoneSettingsService(storage).gameModelPreference.getSnapshot(), "games-only");
  service.deleteModelConnection("games-only");
  assert.equal(service.gameModelPreference.getSnapshot(), "games-only");
  assert.throws(() => service.gameModelPreference.select("games-only"), /连接不存在/);
  service.deleteModelConnection("browser-only");
  assert.equal(service.browserModelPreference.getSnapshot(), "browser-only");
  assert.throws(() => service.browserModelPreference.select("browser-only"), /连接不存在/);
});

test("automatic devices track the theme while a fixed shell survives style changes and reload", () => {
  let stored: PhoneSettings = structuredClone(defaultSettings);
  const storage: SettingsStorage = {
    ...library,
    read: () => stored,
    save: (value) => {
      stored = value;
    },
  };
  const settings = new PhoneSettingsService(storage).appearance;
  const model = () => resolveDeviceModel(settings.getSnapshot());
  assert.equal(model(), "iphone-6s");
  settings.setSystemStyle("metro");
  assert.equal(model(), "lumia");
  settings.setSystemStyle("ios26");
  assert.equal(model(), "iphone-17");
  settings.setDeviceModel("lumia");
  settings.setSystemStyle("classic");
  assert.equal(
    resolveDeviceModel(new PhoneSettingsService(storage).appearance.getSnapshot()),
    "lumia",
  );
  settings.setDeviceModel("auto");
  assert.equal(model(), "iphone-6s");
  assert.equal(stored.appearance.deviceModel, "auto");
});

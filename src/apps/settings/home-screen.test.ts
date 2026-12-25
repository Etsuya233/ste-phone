import { clearTiles } from "../../core/launcher/tile-appearance.ts";
import { pack, pin, place, unpin } from "../../core/launcher/tiles.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { PhoneSettingsService, defaultSettings } from "./settings-service.ts";
import type { SettingsStorage, PhoneSettings, PhoneSettingsV3 } from "./ports/settings-storage.ts";

function storageWith(initial?: PhoneSettings | PhoneSettingsV3): SettingsStorage {
  let stored = initial;
  return {
    read: () => stored,
    save: (settings) => {
      stored = settings;
    },
    listWallpapers: async () => [],
    uploadWallpaper: async () => {
      throw new Error("unused");
    },
    imageUrl: (path) => path,
  };
}

test("v3 migration adds the store and preserves wallpaper and model credentials", () => {
  const legacy: PhoneSettingsV3 = {
    version: 3,
    wallpaper: { kind: "image", path: "/wallpaper.png" },
    blur: true,
    modelConnections: [
      {
        id: "model",
        name: "Test",
        model: "test",
        baseUrl: "https://example.com/v1",
        apiKey: "secret",
        customHeaders: {},
      },
    ],
    defaultModelConnectionId: "model",
  };
  const storage = storageWith(legacy);
  const service = new PhoneSettingsService(storage);
  assert.deepEqual(service.getState(), {
    ...legacy,
    version: 9,
    mapModelConnectionId: null,
    appearance: { deviceModel: "iphone-6s", systemStyle: "classic" },
    performance: { systemAnimations: false, appLimit: null },
    wechatHistoryMessageLimit: 100,
    wechatSendMode: "delayed",
    homeLayout: {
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
    },
  });
  assert.deepEqual(storage.read(), service.getState());
  assert.equal(service.modelConnections.getConnection("model").apiKey, "secret");
});

test("the previous default grid and single-icon dock remain unchanged on reload", () => {
  const previous: PhoneSettings = {
    ...defaultSettings,
    homeLayout: {
      grid: [
        "diary",
        "notes",
        "wechat",
        "database",
        "data-source",
        "logs",
        "foundation",
        "settings",
        "app-store",
        "gallery",
        "image-playground",
        "map",
        "voice-playground",
        "campus-community",
        "browser",
      ],
      dock: ["stopwatch"],
    },
  };
  const storage = storageWith(previous);
  storage.save = () => assert.fail("loading a saved layout should not rewrite it");
  assert.deepEqual(new PhoneSettingsService(storage).homeScreen.getSnapshot(), previous.homeLayout);
});

test("stored layout drops app ids missing from the current catalog", () => {
  const stored = {
    ...defaultSettings,
    homeLayout: {
      grid: ["diary", "removed-grid", "wechat"],
      dock: ["stopwatch", "removed"],
    },
  } as unknown as PhoneSettings;
  const storage = storageWith(stored);
  const service = new PhoneSettingsService(storage);
  assert.deepEqual(service.getState().homeLayout, {
    grid: ["diary", "wechat"],
    dock: ["stopwatch"],
  });
  assert.deepEqual((storage.read() as PhoneSettings).homeLayout, {
    grid: ["diary", "wechat"],
    dock: ["stopwatch"],
  });
});

test("moving between home and dock, uninstalling and reinstalling survive a new session", () => {
  const storage = storageWith();
  const service = new PhoneSettingsService(storage);
  const home = service.homeScreen;
  const original = home.getSnapshot();
  home.move("settings", "grid", 0);
  home.move("stopwatch", "dock", 0);
  home.move("foundation", "grid", 0);
  home.uninstall("database");
  assert.equal(home.getSnapshot().grid.includes("database"), false);
  service.setWallpaper({ kind: "image", path: "/new.png" }, true);
  home.install("database");
  assert.deepEqual(home.getSnapshot(), {
    grid: [
      "foundation",
      "settings",
      "diary",
      "notes",
      "gallery",
      "map",
      "data-source",
      "image-playground",
      "voice-playground",
      "games",
      "mind-reader",
      "poker",
      "app-store",
      "logs",
      "database",
    ],
    dock: ["stopwatch", "wechat", "campus-community", "browser"],
  });
  assert.deepEqual(new PhoneSettingsService(storage).homeScreen.getSnapshot(), home.getSnapshot());
  assert.deepEqual(original, defaultSettings.homeLayout);
  assert.equal(service.wallpaper.getSnapshot().url, "/new.png");
  assert.equal(Object.isFrozen(home.getSnapshot().grid), true);
});

test("the three system apps cannot be uninstalled and a full dock rejects a fifth icon", () => {
  const service = new PhoneSettingsService(storageWith());
  const home = service.homeScreen;
  const before = home.getSnapshot();
  for (const app of ["data-source", "settings", "app-store"] as const) {
    assert.throws(() => home.uninstall(app), /不可卸载/);
  }
  assert.equal(home.getSnapshot(), before);
  const full = home.getSnapshot();
  assert.throws(() => home.move("foundation", "dock", 4), /最多放四个/);
  assert.equal(home.getSnapshot(), full);
  home.move("wechat", "dock", 3);
  assert.equal(home.getSnapshot().dock[3], "wechat");
});

test("failed persistence leaves home layout, installation state and notifications unchanged", () => {
  const storage = storageWith(defaultSettings);
  storage.save = () => {
    throw new Error("save denied");
  };
  const home = new PhoneSettingsService(storage).homeScreen;
  let notified = 0;
  home.subscribe(() => notified++);
  const before = home.getSnapshot();
  assert.throws(() => home.uninstall("foundation"), /save denied/);
  assert.throws(() => home.move("settings", "dock", 0), /save denied/);
  assert.equal(home.getSnapshot(), before);
  assert.equal(notified, 0);
});

test("diary remains installed by default and can be reinstalled from the store", () => {
  const storage = storageWith();
  const home = new PhoneSettingsService(storage).homeScreen;
  assert.equal(home.getSnapshot().grid[0], "diary");
  home.uninstall("diary");
  assert.equal(home.getSnapshot().grid.includes("diary"), false);
  home.install("diary");
  assert.equal(home.getSnapshot().grid.at(-1), "diary");
  assert.deepEqual(new PhoneSettingsService(storage).homeScreen.getSnapshot(), home.getSnapshot());
});

test("existing layouts can install map without changing other installed apps", () => {
  const previous = {
    ...defaultSettings,
    homeLayout: {
      grid: ["diary", "settings", "data-source", "app-store"] as const,
      dock: ["stopwatch"] as const,
    },
  };
  const service = new PhoneSettingsService(storageWith(previous));
  assert.deepEqual(service.homeScreen.getSnapshot(), previous.homeLayout);
  service.homeScreen.install("map");
  const layout = service.homeScreen.getSnapshot();
  assert.deepEqual(layout.grid, [...previous.homeLayout.grid, "map"]);
  service.homeScreen.uninstall("map");
  assert.deepEqual(service.homeScreen.getSnapshot(), previous.homeLayout);
});

test("Start pins survive reload independently of installation and classic icon order", () => {
  const storage = storageWith();
  const home = new PhoneSettingsService(storage).homeScreen;
  const classic = home.getSnapshot();
  home.saveTiles(unpin(home.getTiles(), "wechat"));
  assert(home.getInstalled().includes("wechat"));
  assert.deepEqual(home.getSnapshot(), classic);
  home.move("notes", "grid", 0);
  const reload = new PhoneSettingsService(storage).homeScreen;
  assert(!reload.getTiles().tiles.some((t) => t.app === "wechat"));
  reload.saveTiles(pin(reload.getTiles(), "wechat"));
  reload.uninstall("wechat");
  assert(!reload.getInstalled().includes("wechat"));
  assert(!reload.getTiles().tiles.some((t) => t.app === "wechat"));
  assert.throws(() => reload.saveTiles(pin(reload.getTiles(), "wechat")), /未安装/);
  reload.install("wechat");
  assert(!reload.getTiles().tiles.some((t) => t.app === "wechat"));
  reload.saveTiles({ ...reload.getTiles(), tiles: [] });
  assert.deepEqual(new PhoneSettingsService(storage).homeScreen.getTiles().tiles, []);
});

test("Start preserves gaps, displaces collisions and repacks both densities without overlaps", () => {
  const storage = storageWith();
  const home = new PhoneSettingsService(storage).homeScreen;
  const layout = home.getTiles();
  const moved = place(layout, {
    ...layout.tiles[0]!,
    x: 3,
    y: 16,
    size: "medium",
    accent: "violet",
    live: false,
  });
  assert.deepEqual(moved.tiles.slice(0, -1), layout.tiles.slice(1));
  assert.equal(moved.tiles.at(-1)!.x, 2);
  home.saveTiles({ ...moved, wallpaper: true });
  assert.deepEqual(new PhoneSettingsService(storage).homeScreen.getTiles(), {
    ...moved,
    wallpaper: true,
  });
  for (const columns of [6, 4] as const) {
    let next = pack(moved, columns);
    for (const tile of moved.tiles) {
      next = place(next, { ...tile, x: 2, y: 1, size: "wide" });
      home.saveTiles(next);
      assert.equal(next.tiles.length, moved.tiles.length);
    }
  }
});

test("Start preserves independent tile shadows across layout changes and reloads", () => {
  const storage = storageWith();
  const home = new PhoneSettingsService(storage).homeScreen;
  const legacy = { ...home.getTiles(), wallpaper: true };
  home.saveTiles(legacy);
  const restored = new PhoneSettingsService(storage).homeScreen;
  assert.deepEqual(restored.getTiles(), legacy);
  const appearance = {
    ...clearTiles,
    icon: { ...clearTiles.icon, x: -6, color: "#104aff" },
    text: { ...clearTiles.text, enabled: false },
  };
  restored.saveTiles({ ...legacy, appearance });
  restored.saveTiles({ ...pack(restored.getTiles(), 6), wallpaper: false });
  const saved = new PhoneSettingsService(storage).homeScreen.getTiles();
  assert.equal(saved.wallpaper, false);
  assert.deepEqual(saved.appearance, appearance);
  assert.ok(Object.isFrozen(saved.appearance.icon));
  for (const invalid of [
    { tint: 101 },
    { shade: -1 },
    { icon: { ...appearance.icon, blur: 21 } },
    { text: { ...appearance.text, color: "red" } },
  ]) {
    assert.throws(
      () => restored.saveTiles({ ...saved, appearance: { ...appearance, ...invalid } }),
      /磁贴外观/,
    );
  }
  assert.deepEqual(restored.getTiles(), saved);
});

test("Start rejects corrupt geometry and restores only pins still installed", () => {
  const home = new PhoneSettingsService(storageWith()).homeScreen;
  const before = home.getTiles();
  for (const tile of [
    { ...before.tiles[0]!, y: -1 },
    { ...before.tiles[0]!, x: 2 },
    { ...before.tiles[0]!, accent: "missing" },
  ]) {
    assert.throws(() => home.saveTiles({ ...before, tiles: [tile] }), /磁贴/);
  }
  assert.throws(
    () => home.saveTiles({ ...before, tiles: [...before.tiles, before.tiles[0]!] }),
    /磁贴/,
  );
  assert.equal(home.getTiles(), before);
  const restored = new PhoneSettingsService(
    storageWith({
      ...defaultSettings,
      homeLayout: { grid: ["settings"], dock: [] },
      metroHome: before,
    }),
  );
  assert.deepEqual(
    restored.homeScreen.getTiles().tiles.map((t) => t.app),
    ["settings"],
  );
});

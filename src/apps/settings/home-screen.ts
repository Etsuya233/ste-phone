import { defaultTiles, validateTiles, unpin } from "../../core/launcher/tiles.ts";
import { appCatalog } from "../../core/launcher/catalog.ts";
import type { PhoneSettings } from "./ports/settings-storage.ts";
import type { HomeScreenSettings } from "./public.ts";
import { metroAccentPresets } from "./theme-catalog.ts";

export function restoreHome(settings: PhoneSettings): PhoneSettings {
  const { homeLayout, metroHome } = settings;
  const grid = homeLayout.grid.filter((id) => Object.hasOwn(appCatalog, id));
  const dock = homeLayout.dock.filter((id) => Object.hasOwn(appCatalog, id));
  const tiles = metroHome?.tiles.filter(
    (tile) => grid.includes(tile.app) || dock.includes(tile.app),
  );
  if (
    grid.length === homeLayout.grid.length &&
    dock.length === homeLayout.dock.length &&
    tiles?.length === metroHome?.tiles.length
  ) {
    return settings;
  }
  return {
    ...settings,
    homeLayout: { grid, dock },
    ...(metroHome && { metroHome: { ...metroHome, tiles: tiles! } }),
  };
}

function createSnapshot({ homeLayout, metroHome }: PhoneSettings) {
  // The classic desktop contains every installed app exactly once. Pinning on
  // other desktops does not change that list or the classic icon order.
  const classic = Object.freeze({
    grid: Object.freeze([...homeLayout.grid]),
    dock: Object.freeze([...homeLayout.dock]),
  });
  const installed = Object.freeze([...classic.grid, ...classic.dock]);
  const layout = metroHome ?? defaultTiles(installed);
  const { appearance } = layout;
  const tiles = Object.freeze({
    ...layout,
    ...(appearance && {
      appearance: Object.freeze({
        ...appearance,
        icon: Object.freeze({ ...appearance.icon }),
        text: Object.freeze({ ...appearance.text }),
      }),
    }),
    tiles: Object.freeze(layout.tiles.map((t) => Object.freeze({ ...t }))),
  });
  return { classic, installed, tiles, homeLayout, metroHome };
}

export function createHomeScreen(
  read: () => PhoneSettings,
  save: (settings: PhoneSettings) => void,
  subscribe: HomeScreenSettings["subscribe"],
): HomeScreenSettings {
  let current: ReturnType<typeof createSnapshot>;
  function snapshot() {
    const settings = read();
    if (current?.homeLayout !== settings.homeLayout || current.metroHome !== settings.metroHome) {
      current = createSnapshot(settings);
    }
    return current;
  }
  return {
    getSnapshot: () => snapshot().classic,
    getInstalled: () => snapshot().installed,
    getTiles: () => snapshot().tiles,
    saveTiles: (layout) => {
      validateTiles(
        layout,
        metroAccentPresets.map((p) => p.id),
      );
      if (layout.tiles.some((t) => !snapshot().installed.includes(t.app))) {
        throw new Error("应用未安装");
      }
      save({ ...read(), metroHome: layout });
    },
    subscribe,
    install: (app) => {
      if (snapshot().installed.includes(app)) {
        throw new Error("应用已安装");
      }
      save({
        ...read(),
        metroHome: snapshot().tiles,
        homeLayout: {
          ...read().homeLayout,
          grid: [...read().homeLayout.grid, app],
        },
      });
    },
    uninstall: (app) => {
      if (!appCatalog[app].removable) {
        throw new Error("此应用不可卸载");
      }
      if (!snapshot().installed.includes(app)) {
        throw new Error("应用未安装");
      }
      save({
        ...read(),
        metroHome: unpin(snapshot().tiles, app),
        homeLayout: {
          grid: read().homeLayout.grid.filter((id) => id !== app),
          dock: read().homeLayout.dock.filter((id) => id !== app),
        },
      });
    },
    move: (app, area, index) => {
      const layout = read().homeLayout;
      if (!snapshot().installed.includes(app)) {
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
      save({ ...read(), homeLayout: next });
    },
  };
}

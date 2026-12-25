import { validateTileAppearance, type TileAppearance } from "./tile-appearance.ts";
import type { AppId } from "./catalog.ts";

export const tileSizes = { small: [1, 1], medium: [2, 2], wide: [4, 2] } as const;
export type TileSize = keyof typeof tileSizes;
export interface Tile {
  readonly app: AppId;
  readonly size: TileSize;
  readonly x: number;
  readonly y: number;
  readonly accent?: string;
  readonly live?: boolean;
}
export interface TileLayout {
  readonly columns: 4 | 6;
  readonly wallpaper: boolean;
  readonly appearance?: TileAppearance;
  readonly tiles: readonly Tile[];
}

function overlaps(a: Tile, b: Tile) {
  const [w, h] = tileSizes[a.size],
    [bw, bh] = tileSizes[b.size];
  return a.x < b.x + bw && a.x + w > b.x && a.y < b.y + bh && a.y + h > b.y;
}

export function rows(tiles: readonly Tile[]) {
  return Math.max(0, ...tiles.map((t) => t.y + tileSizes[t.size][1]));
}

function fit(
  tiles: readonly Tile[],
  columns: number,
  entry: Pick<Tile, "app" | "size" | "accent" | "live">,
): Tile {
  const width = tileSizes[entry.size][0];
  for (let y = 0; ; y++) {
    for (let x = 0; x <= columns - width; x++) {
      const tile = { ...entry, x, y };
      if (!tiles.some((t) => overlaps(t, tile))) {
        return tile;
      }
    }
  }
}

export function pack(layout: TileLayout, columns: TileLayout["columns"]): TileLayout {
  const tiles: Tile[] = [];
  for (const entry of layout.tiles) {
    tiles.push(fit(tiles, columns, entry));
  }
  return { ...layout, columns, tiles: ordered(tiles) };
}

export function defaultTiles(installed: readonly AppId[]): TileLayout {
  const entries: [AppId, TileSize][] = [
    ["wechat", "wide"],
    ["gallery", "medium"],
    ["diary", "medium"],
    ["campus-community", "medium"],
    ["browser", "small"],
    ["settings", "small"],
    ["map", "small"],
    ["notes", "small"],
    ["games", "medium"],
    ["image-playground", "medium"],
    ["app-store", "small"],
    ["data-source", "small"],
    ["stopwatch", "small"],
    ["voice-playground", "small"],
  ];
  return pack(
    {
      columns: 4,
      wallpaper: false,
      tiles: entries
        .filter(([id]) => installed.includes(id))
        .map(([app, size]) => ({ app, size, x: 0, y: 0 })),
    },
    4,
  );
}

export function unpin(layout: TileLayout, app: AppId): TileLayout {
  return { ...layout, tiles: layout.tiles.filter((t) => t.app !== app) };
}

function ordered(tiles: Tile[]) {
  return tiles.sort((a, b) => a.y - b.y || a.x - b.x);
}

export function pin(layout: TileLayout, app: AppId): TileLayout {
  const tile = fit(layout.tiles, layout.columns, { app, size: "medium" });
  return { ...layout, tiles: ordered([...layout.tiles, tile]) };
}

// Leave deliberate gaps intact. Only the tiles actually displaced by the drop need new homes.
export function place(layout: TileLayout, entry: Tile): TileLayout {
  const x = Math.max(0, Math.min(entry.x, layout.columns - tileSizes[entry.size][0]));
  const tile = { ...entry, x, y: Math.max(0, entry.y) };
  const rest = layout.tiles.filter((t) => t.app !== entry.app);
  const tiles = [tile, ...rest.filter((t) => !overlaps(t, tile))];
  for (const displaced of rest.filter((t) => overlaps(t, tile))) {
    tiles.push(fit(tiles, layout.columns, displaced));
  }
  return { ...layout, tiles: ordered(tiles) };
}

export function validateTiles(layout: TileLayout, accents: readonly string[]) {
  if (
    !layout ||
    ![4, 6].includes(layout.columns) ||
    typeof layout.wallpaper !== "boolean" ||
    !Array.isArray(layout.tiles)
  ) {
    throw new Error("磁贴布局无效");
  }
  if (layout.appearance !== undefined) {
    validateTileAppearance(layout.appearance);
  }
  const seen: Tile[] = [];
  for (const t of layout.tiles as readonly Tile[]) {
    if (
      !t ||
      typeof t.app !== "string" ||
      typeof t.size !== "string" ||
      !Object.hasOwn(tileSizes, t.size) ||
      !Number.isInteger(t.x) ||
      t.x < 0 ||
      t.x + tileSizes[t.size][0] > layout.columns ||
      !Number.isSafeInteger(t.y) ||
      t.y < 0 ||
      (t.live !== undefined && typeof t.live !== "boolean") ||
      (t.accent !== undefined && !accents.includes(t.accent)) ||
      seen.some((other) => other.app === t.app || overlaps(other, t))
    ) {
      throw new Error("磁贴设置无效");
    }
    seen.push(t);
  }
}

import type { CSSProperties } from "react";
import { classicTiles, type TileShadow } from "../../../core/launcher/tile-appearance.ts";

import { metroAccentPresets } from "../../../apps/settings/public.ts";
import { tileSizes, type Tile } from "../../../core/launcher/tiles.ts";

export function tileStyle(tile: Tile) {
  const accent = metroAccentPresets.find((p) => p.id === tile.accent);
  const [w, h] = tileSizes[tile.size];
  return {
    "--x": tile.x,
    "--y": tile.y,
    "--w": w,
    "--h": h,
    "--row-delay": Math.min(6, tile.y) * 16 + "ms",
    "--tile-color": accent?.swatch,
    "--tile-ink": accent ? (accent.swatchInk ?? "#fff") : undefined,
  } as CSSProperties;
}

function shadowValue({ x, y, blur, color, opacity }: TileShadow) {
  return `${x}px ${y}px ${blur}px color-mix(in srgb, ${color} ${opacity}%, transparent)`;
}

export function tileAppearanceStyle({ tint, shade, icon, text } = classicTiles) {
  return {
    "--tile-tint": tint + "%",
    // Preserve the original #0001 to #0005 gradient at the classic setting.
    "--tile-shade": shade === classicTiles.shade ? 1 / 3 : shade / 100,
    "--tile-icon-filter": icon.enabled ? `drop-shadow(${shadowValue(icon)})` : "none",
    "--tile-text-shadow": text.enabled ? shadowValue(text) : "none",
  } as CSSProperties;
}

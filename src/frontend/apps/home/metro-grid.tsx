import { useRef, useLayoutEffect, type CSSProperties, type KeyboardEvent } from "react";
import { appCatalog, type AppId } from "../../../core/launcher/catalog.ts";
import {
  place,
  unpin,
  rows,
  tileSizes,
  type Tile,
  type TileLayout,
} from "../../../core/launcher/tiles.ts";
import { metroAccentPresets } from "../../../apps/settings/public.ts";
import type { HomeProps } from "./desktop.ts";
import { useTileDrag } from "./use-tile-drag.ts";
import { useSystemMotion } from "../../system/system-motion.tsx";
import { MetroFace, useTileTurns } from "./metro-face.tsx";

function tileStyle(tile: Tile) {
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

function keyMove(
  e: KeyboardEvent,
  tile: Tile,
  layout: TileLayout,
  save: (layout: TileLayout) => void,
  remove: () => void,
) {
  const { x, y } = tile;
  const positions: Record<string, [number, number]> = {
    ArrowLeft: [x - 1, y],
    ArrowRight: [x + 1, y],
    ArrowUp: [x, y - 1],
    ArrowDown: [x, y + 1],
  };
  const target = positions[e.key];
  if (e.key === "Delete") {
    remove();
  }
  if (target) {
    e.preventDefault();
    save(place(layout, { ...tile, x: target[0], y: target[1] }));
  }
}

export function MetroGrid({
  layout,
  edit,
  tile,
  active,
  apps,
  onOpen,
  select,
  save,
  done,
}: Pick<HomeProps, "active" | "apps" | "onOpen"> & {
  tile: Tile | undefined;
  layout: TileLayout;
  edit: boolean;
  select: (tile: Tile) => void;
  save: (layout: TileLayout) => void;
  done: () => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const turns = useTileTurns(useSystemMotion() && active && !edit);
  const drag = useTileDrag({ layout, editing: edit, active, grid, select, save });
  const display = drag.preview ?? layout;
  function remove(id: AppId) {
    save(unpin(layout, id));
    done();
  }

  useLayoutEffect(() => {
    if (!tile || drag.preview) {
      return;
    }
    const slot = grid.current!.querySelector<HTMLElement>("[data-selected=true]")!;
    const scroller = grid.current!.parentElement!;
    const top = slot.offsetTop + 10,
      bottom = top + slot.offsetHeight + 8;
    if (top < scroller.scrollTop) {
      scroller.scrollTop = top - 10;
    } else if (bottom > scroller.scrollTop + scroller.clientHeight) {
      scroller.scrollTop = bottom - scroller.clientHeight;
    }
  }, [tile, drag.preview]);
  function renderTile(saved: Tile) {
    const id = saved.app;
    const pos = display.tiles.find((t) => t.app === id)!;
    const current = tile?.app === id;
    return (
      <div
        className="metro-slot"
        data-size={pos.size}
        key={id}
        data-selected={current}

        style={tileStyle(pos)}
      >
        <button
          className="home-app metro-tile"
          data-app={id}
          aria-label={(edit ? "移动" : "打开") + appCatalog[id].name}
          onContextMenu={(e) => {
            e.preventDefault();
            select(saved);
          }}
          onPointerDown={(e) => drag.start(e, saved)}
          onClick={(e) => {
            if (drag.suppress.current && e.detail) {
              return;
            }
            if (edit) {
              select(saved);
            } else {
              onOpen(e, id);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "F2" || e.key === "ContextMenu") {
              e.preventDefault();
              select(saved);
            }
            if (edit) {
              keyMove(e, saved, layout, save, () => remove(id));
            }
          }}
        >
          <MetroFace tile={saved} active={active} source={apps[id].homeContent} turns={turns} />
        </button>
        {current && (
          <button
            className="metro-unpin"
            aria-label={"取消固定" + appCatalog[id].name}
            onClick={() => remove(id)}
          >
            −
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className="metro-grid"
      aria-label="开始屏幕"
      ref={grid}
      data-wallpaper={layout.wallpaper}
      style={
        {
          "--rows": drag.preview
            ? Math.max(rows(layout.tiles), rows(display.tiles))
            : rows(layout.tiles),
        } as CSSProperties
      }
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          done();
        }
      }}
    >
      {layout.tiles.map(renderTile)}
    </div>
  );
}

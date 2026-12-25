import {
  useImperativeHandle,
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import { type AppId } from "../../../core/launcher/catalog.ts";
import { pack, place, type Tile, type TileLayout } from "../../../core/launcher/tiles.ts";
import { metroAccentPresets } from "../../../apps/settings/public.ts";
import { MetroGrid } from "./metro-grid.tsx";
import { backAction } from "../../foundation/back-action.ts";
import { Alert } from "../../foundation/alert.tsx";
import { bindPivotSwipe } from "../../foundation/pivot-swipe.ts";
import { useSystemMotion } from "../../system/system-motion.tsx";
import type { HomeProps } from "./desktop.ts";
import { MetroAppList } from "./metro-app-list.tsx";

function TileSettings({
  tile,
  layout,
  save,
  live,
  done,
}: {
  tile: Tile | undefined;
  layout: TileLayout;
  save: (layout: TileLayout) => void;
  live: boolean;
  done: () => void;
}) {
  function change(update: Partial<Tile>) {
    save(place(layout, { ...tile!, ...update }));
  }
  return (
    <div className="metro-options">
      {tile ? (
        <>
          <div className="metro-colors">
            <button
              aria-label="跟随主题色"
              aria-pressed={!tile.accent}
              onClick={() => change({ accent: undefined })}
            >
              ↺
            </button>
            {metroAccentPresets.map((p) => (
              <button
                key={p.id}
                aria-label={p.label}
                aria-pressed={p.id === tile.accent}
                style={{ background: p.swatch }}
                onClick={() => change({ accent: p.id })}
              />
            ))}
          </div>
          <div>
            {(["small", "medium", "wide"] as const).map((size, i) => (
              <button key={size} aria-pressed={tile.size === size} onClick={() => change({ size })}>
                {["小", "中", "宽"][i]}
              </button>
            ))}
            {live && (
              <button
                aria-pressed={tile.live !== false}
                onClick={() => change({ live: tile.live === false })}
              >
                动态
              </button>
            )}
            <button onClick={done}>完成</button>
          </div>
        </>
      ) : (
        <div>
          {([4, 6] as const).map((n) => (
            <button
              key={n}
              aria-pressed={layout.columns === n}
              onClick={() => save(pack(layout, n))}
            >
              {n} 列
            </button>
          ))}
          <button
            aria-pressed={layout.wallpaper}
            onClick={() => save({ ...layout, wallpaper: !layout.wallpaper })}
          >
            透视壁纸
          </button>
          <button onClick={done}>完成</button>
        </div>
      )}
    </div>
  );
}

function useStartSwipe(enabled: boolean, list: boolean, showList: (list: boolean) => void) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!enabled) {
      return;
    }
    const el = root.current!;
    const unbind = bindPivotSwipe(el, {
      drag(dx) {
        const offset = list ? Math.max(0, dx) : Math.min(0, dx);
        el.dataset.swiping = "";
        el.style.setProperty("--drag", offset + "px");
      },
      finish(step) {
        delete el.dataset.swiping;
        el.style.removeProperty("--drag");
        if (step) {
          showList(step > 0);
        }
      },
    });
    return () => {
      unbind();
      delete el.dataset.swiping;
      el.style.removeProperty("--drag");
    };
  }, [enabled, list, showList]);
  return root;
}

// 磁贴共用同一张视口大小的壁纸。滚动时抵消磁贴位移，只有视差部分随进度移动。
function useTileWallpaper(enabled: boolean) {
  const scroll = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!enabled) {
      return;
    }
    const viewport = scroll.current!;
    function sync() {
      const distance = viewport.scrollHeight - viewport.clientHeight;
      const top = viewport.scrollTop;
      // 滚动范围很小时只移动壁纸的中间一段，避免壁纸跑得比磁贴快。
      const range = Math.max(distance, viewport.clientHeight / 2);
      const progress =
        range > 0 ? Math.max(0, Math.min(1, 0.5 + (top - distance / 2) / range)) : 0.5;
      viewport.style.setProperty("--wallpaper-scroll", top + "px");
      viewport.style.setProperty("--wallpaper-progress", String(progress));
    }
    sync();
    // 切换列数、移动磁贴和展开编辑栏都可以改变滚动范围，不一定触发 scroll。
    const observer = new ResizeObserver(sync);
    observer.observe(viewport);
    observer.observe(viewport.querySelector(".metro-grid")!);
    viewport.addEventListener("scroll", sync, { passive: true });
    return () => {
      observer.disconnect();
      viewport.removeEventListener("scroll", sync);
    };
  }, [enabled]);
  return scroll;
}

export function MetroHome({
  actions,
  homeScreen,
  apps,
  active,
  onOpen,
  onUninstall,
  editing,
  onEditingChange,
  wallpaperUrl,
}: HomeProps) {
  const layout = useSyncExternalStore(homeScreen.subscribe, homeScreen.getTiles);
  const installed = useSyncExternalStore(homeScreen.subscribe, homeScreen.getInstalled);

  const [selected, setSelected] = useState<AppId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [list, setList] = useState(false);
  const tile = editing ? layout.tiles.find((t) => t.app === selected) : undefined;
  const [visible, setVisible] = useState(!document.hidden);
  const live = active && visible && !list;
  const motion = useSystemMotion();
  const scroll = useTileWallpaper(layout.wallpaper);

  useEffect(() => {
    const change = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, []);
  useEffect(() => {
    if (!active) {
      onEditingChange(false);
      setError(null);
    }
  }, [active, onEditingChange]);
  function select(t?: Tile) {
    setList(false);
    setSelected(t?.app ?? null);
    onEditingChange(true);
  }
  function done() {
    onEditingChange(false);
  }
  const searchInput = useRef<HTMLInputElement>(null);
  const [searchFocus, requestSearch] = useState(false);
  useImperativeHandle(
    actions,
    () => ({
      start() {
        setList(false);
      },
      search() {
        onEditingChange(false);
        setList(true);
        requestSearch(true);
      },
    }),
    [onEditingChange],
  );
  useLayoutEffect(() => {
    if (active && list && searchFocus) {
      searchInput.current!.focus({ preventScroll: true });
      searchInput.current!.select();
      requestSearch(false);
    }
  }, [active, list, searchFocus]);
  const root = useStartSwipe(active && !editing && !error, list, setList);
  function attempt(fn: () => void) {
    try {
      fn();
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  function save(next: TileLayout) {
    attempt(() => homeScreen.saveTiles(next));
  }
  return (
    <div
      className="home-screen metro-start"
      ref={root}
      data-list={list}
      data-edit={editing}
      data-motion={motion}
      style={
        {
          "--columns": layout.columns,
          "--picture": wallpaperUrl ? `url(${JSON.stringify(wallpaperUrl)})` : undefined,
        } as CSSProperties
      }
      onKeyDown={(e) => {
        if ((editing || list) && e.key === "Escape" && !error) {
          e.preventDefault();
          e.stopPropagation();
          setList(false);
          done();
        } else if (!editing && e.key === "ArrowLeft") {
          setList(true);
        } else if (list && e.key === "ArrowRight" && !(e.target instanceof HTMLInputElement)) {
          setList(false);
        }
      }}
    >
      <div className="metro-board" inert={list} aria-hidden={list}>
        <div className="metro-scroll" ref={scroll}>
          <MetroGrid
            layout={layout}
            tile={tile}
            edit={editing}
            active={live}
            apps={apps}
            onOpen={onOpen}
            select={select}
            save={save}
            done={done}
          />
          <div className="metro-links">
            <button aria-label="开始屏幕设置" onClick={() => select()}>
              •••
            </button>
            <button
              onClick={() => {
                done();
                setList(true);
              }}
            >
              所有应用 <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
        {editing && (
          <TileSettings
            tile={tile}
            layout={layout}
            done={done}
            save={save}
            live={!!tile && !!apps[tile.app].homeContent}
          />
        )}
      </div>
      <div
        className="metro-apps"
        inert={!list}
        aria-hidden={!list}
        ref={backAction(list ? { onClick: () => setList(false) } : undefined)}
      >
        <MetroAppList
          searchInput={searchInput}
          installed={installed}
          layout={layout}
          active={active && list}
          save={save}
          onOpen={onOpen}
          onUninstall={(id) => attempt(() => onUninstall(id))}
        />
      </div>
      {error && (
        <Alert
          active={active}
          title="操作失败"
          onDismiss={() => setError(null)}
          actions={[{ label: "好", onClick: () => setError(null) }]}
        >
          {error}
        </Alert>
      )}
    </div>
  );
}

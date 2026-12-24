import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import { place, rows, type Tile, type TileLayout } from "../../../core/launcher/tiles.ts";
import { observePageSwipe } from "../../foundation/page-swipe.ts";

interface DragOptions {
  layout: TileLayout;
  editing: boolean;
  active: boolean;
  grid: RefObject<HTMLDivElement | null>;
  select: (tile: Tile) => void;
  save: (layout: TileLayout) => void;
}

export function useTileDrag({ layout, editing, grid, active, select, save }: DragOptions) {
  const [preview, setPreview] = useState<TileLayout | null>(null);
  const cancelDrag = useRef<() => void>(undefined);
  const suppress = useRef(false);
  useEffect(() => {
    if (!active || !editing) {
      cancelDrag.current?.();
    }
  }, [active, editing]);
  useEffect(() => () => cancelDrag.current?.(), []);
  function start(event: ReactPointerEvent<HTMLButtonElement>, tile: Tile) {
    if (!event.isPrimary || event.button !== 0) {
      return;
    }
    const button = event.currentTarget,
      root = grid.current!,
      scroll = root.parentElement!;
    const controller = new AbortController();
    const first = event.nativeEvent;
    const bounds = root.getBoundingClientRect(),
      scale = bounds.width / root.clientWidth;
    const cell = (root.clientWidth + 6) / layout.columns;
    const top = scroll.scrollTop;
    const limit = rows(layout.tiles);
    let lastX: number | undefined, lastY: number | undefined;
    let armed = editing,
      frame = 0,
      point = first,
      draft: TileLayout | undefined;
    suppress.current = false;
    const timer = setTimeout(() => {
      armed = true;
      select(tile);
      suppress.current = true;
    }, 480);
    function finish() {
      controller.abort();
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      cancelDrag.current = undefined;
      setPreview(null);
    }
    function update() {
      const rect = scroll.getBoundingClientRect();
      const velocity =
        point.clientY < rect.top + 32 * scale
          ? -6
          : point.clientY > rect.bottom - 32 * scale
            ? 6
            : 0;
      if (velocity) {
        scroll.scrollTop += velocity;
      }
      const dx = (point.clientX - first.clientX) / scale,
        dy = (point.clientY - first.clientY) / scale + scroll.scrollTop - top;
      const x = tile.x + Math.round(dx / cell),
        y = Math.min(limit, tile.y + Math.round(dy / cell));
      if (lastX !== x || lastY !== y) {
        lastX = x;
        lastY = y;
        draft = place(layout, { ...tile, x, y });
        setPreview(draft);
      }
      frame = velocity ? requestAnimationFrame(update) : 0;
    }
    function move(e: PointerEvent) {
      if (e.pointerId !== first.pointerId) {
        return;
      }
      if (!draft && Math.hypot(e.clientX - first.clientX, e.clientY - first.clientY) < 7 * scale) {
        return;
      }
      if (!armed) {
        // 鼠标拖动后回到同一块磁贴仍会收到 click。
        suppress.current = true;
        return finish();
      }
      if (!draft) {
        clearTimeout(timer);
        button.setPointerCapture(first.pointerId);
        select(tile);
        suppress.current = true;
      }
      point = e;
      cancelAnimationFrame(frame);
      update();
    }
    function release(e: PointerEvent) {
      if (e.pointerId !== first.pointerId) {
        return;
      }
      finish();
      if (draft) {
        save(draft);
      }
    }
    cancelDrag.current = finish;
    observePageSwipe(button, controller.signal, move, release, finish);
  }
  return { start, preview, suppress };
}

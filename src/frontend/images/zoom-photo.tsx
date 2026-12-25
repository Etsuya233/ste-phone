import { useEffect, useRef, useState } from "react";
import { GalleryPhoto } from "./gallery-photo.tsx";
import { Button } from "../foundation/button.tsx";

const initial = { x: 0, y: 0, zoom: 1 };
type Point = { x: number; y: number };

function localPoint(el: HTMLElement, point: { clientX: number; clientY: number }) {
  const box = el.getBoundingClientRect();
  return {
    x: ((point.clientX - box.left) / box.width - 0.5) * el.clientWidth,
    y: ((point.clientY - box.top) / box.height - 0.5) * el.clientHeight,
  };
}

function pinch(el: HTMLElement, touches: TouchList) {
  const a = localPoint(el, touches[0]!);
  const b = localPoint(el, touches[1]!);
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
}

// 保持手指下的图像点随双指中心移动，横竖图留白不计入可拖动范围。
function transform(
  img: HTMLImageElement,
  origin: typeof initial,
  start: Point,
  end: Point,
  requested: number,
) {
  const zoom = Math.max(1, Math.min(6, requested));
  if (zoom <= 1 + Number.EPSILON) {
    return initial;
  }
  const ratio = zoom / origin.zoom;
  const width = img.clientWidth,
    height = img.clientHeight;
  const scale = Math.min(width / img.naturalWidth, height / img.naturalHeight) * zoom;
  const limitX = Math.max(0, (img.naturalWidth * scale - width) / 2);
  const limitY = Math.max(0, (img.naturalHeight * scale - height) / 2);
  return {
    zoom,
    x: Math.max(-limitX, Math.min(limitX, end.x + (origin.x - start.x) * ratio)),
    y: Math.max(-limitY, Math.min(limitY, end.y + (origin.y - start.y) * ratio)),
  };
}

function usePhotoZoom(ready: boolean) {
  const [view, setView] = useState(initial);
  const media = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; start: Point; origin: typeof initial } | null>(null);
  const lastTap = useRef<(Point & { time: number }) | null>(null);
  const zoomed = view.zoom > 1;

  useEffect(() => {
    if (!ready) {
      return;
    }
    const el = media.current!;
    const img = el.querySelector("img")!;
    let start: ReturnType<typeof pinch> | undefined;
    // 单指沿用浏览器原生翻页，第二根手指落下时接管缩放。
    function begin(e: TouchEvent) {
      if (e.touches.length < 2) {
        return;
      }
      e.preventDefault();
      drag.current = null;
      lastTap.current = null;
      start = pinch(el, e.touches);
    }
    function move(e: TouchEvent) {
      if (!start || e.touches.length !== 2) {
        return;
      }
      e.preventDefault();
      const from = start;
      const to = pinch(el, e.touches);
      start = to;
      if (from.distance > 0) {
        setView((v) => transform(img, v, from, to, (v.zoom * to.distance) / from.distance));
      }
    }
    function end(e: TouchEvent) {
      start = e.touches.length === 2 ? pinch(el, e.touches) : undefined;
    }
    function wheel(e: WheelEvent) {
      if (!e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        return;
      }
      e.preventDefault();
      const at = localPoint(el, e);
      const delta = e.deltaMode === 0 ? e.deltaY : e.deltaY * 16;
      setView((v) => transform(img, v, at, at, v.zoom * Math.exp(-delta * 0.002)));
    }
    const controller = new AbortController();
    const options = { passive: false, signal: controller.signal };
    el.addEventListener("touchstart", begin, options);
    el.addEventListener("touchmove", move, options);
    el.addEventListener("touchend", end, options);
    el.addEventListener("touchcancel", end, options);
    el.addEventListener("wheel", wheel, options);
    const resize = new ResizeObserver(() => {
      if (el.clientWidth) {
        setView((v) => transform(img, v, v, v, v.zoom));
      }
    });
    resize.observe(el);
    return () => {
      controller.abort();
      resize.disconnect();
    };
  }, [ready]);
  return { view, setView, media, drag, lastTap, zoomed };
}

export function ZoomPhoto({ imagePath, description }: { imagePath: string; description: string }) {
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const { view, setView, media, drag, lastTap, zoomed } = usePhotoZoom(status === "ready");
  if (status === "failed") {
    return (
      <div className="gallery-viewer-media">
        图片不可用<Button onClick={() => setStatus("loading")}>重新加载</Button>
      </div>
    );
  }
  return (
    <div
      className="gallery-viewer-media"
      ref={media}
      data-zoomed={zoomed || undefined}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0 || status !== "ready") {
          return;
        }
        drag.current = {
          id: event.pointerId,
          start: localPoint(event.currentTarget, event),
          origin: view,
        };
        if (zoomed) {
          event.currentTarget.setPointerCapture(event.pointerId);
        }
      }}
      onPointerMove={(event) => {
        const gesture = drag.current;
        if (!gesture || gesture.id !== event.pointerId || !zoomed) {
          return;
        }
        const img = event.currentTarget.querySelector("img")!;
        setView(
          transform(
            img,
            gesture.origin,
            gesture.start,
            localPoint(event.currentTarget, event),
            gesture.origin.zoom,
          ),
        );
      }}
      onPointerCancel={() => {
        drag.current = null;
        lastTap.current = null;
      }}
      onPointerUp={(event) => {
        if (event.pointerId !== drag.current?.id) {
          return;
        }
        const { start } = drag.current;
        drag.current = null;
        const point = localPoint(event.currentTarget, event);
        if (Math.hypot(point.x - start.x, point.y - start.y) > 8) {
          return;
        }
        const last = lastTap.current;
        if (
          last &&
          event.timeStamp - last.time < 320 &&
          Math.hypot(last.x - start.x, last.y - start.y) < 32
        ) {
          lastTap.current = null;
          setView(
            transform(
              event.currentTarget.querySelector("img")!,
              view,
              start,
              start,
              zoomed ? 1 : 2.5,
            ),
          );
        } else {
          lastTap.current = { time: event.timeStamp, ...start };
        }
      }}
    >
      {status === "loading" && <span role="status">正在载入原图…</span>}
      <GalleryPhoto
        mode="full"
        path={imagePath}
        alt={description}
        draggable={false}
        style={{
          transform: zoomed ? `translate(${view.x}px,${view.y}px) scale(${view.zoom})` : undefined,
        }}
        onLoad={() => setStatus("ready")}
        onError={() => setStatus("failed")}
      />
    </div>
  );
}

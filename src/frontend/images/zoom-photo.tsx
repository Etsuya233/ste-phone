import { useRef, useState } from "react";
import { GalleryPhoto } from "./gallery-photo.tsx";
import { Button } from "../foundation/button.tsx";

const zoom = 2.5;
type Point = { x: number; y: number };

/** 只允许在放大的实际图像内平移，横竖图留白不计入可拖动范围。 */
export function photoPan(
  point: Point,
  width: number,
  height: number,
  imageWidth: number,
  imageHeight: number,
) {
  const scale = Math.min(width / imageWidth, height / imageHeight) * zoom;
  const limitX = Math.max(0, (imageWidth * scale - width) / 2);
  const limitY = Math.max(0, (imageHeight * scale - height) / 2);
  return {
    x: Math.max(-limitX, Math.min(point.x, limitX)),
    y: Math.max(-limitY, Math.min(point.y, limitY)),
  };
}

export function ZoomPhoto({
  imagePath,
  description,
  zoomed,
  onZoom,
}: {
  imagePath: string;
  description: string;
  zoomed: boolean;
  onZoom(value: boolean): void;
}) {
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const drag = useRef<{ id: number; start: Point; origin: Point } | null>(null);
  const lastTap = useRef<{ time: number; x: number; y: number } | null>(null);
  if (!zoomed && (pan.x || pan.y)) {
    setPan({ x: 0, y: 0 });
  }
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
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) {
          return;
        }
        drag.current = {
          id: event.pointerId,
          start: { x: event.clientX, y: event.clientY },
          origin: pan,
        };
        if (zoomed) {
          event.currentTarget.setPointerCapture(event.pointerId);
        }
      }}
      onPointerMove={(event) => {
        const gesture = drag.current;
        if (!zoomed || !gesture || gesture.id !== event.pointerId || status !== "ready") {
          return;
        }
        const img = event.currentTarget.querySelector("img")!;
        const box = event.currentTarget.getBoundingClientRect();
        setPan(
          photoPan(
            {
              x:
                gesture.origin.x +
                ((event.clientX - gesture.start.x) * img.clientWidth) / box.width,
              y:
                gesture.origin.y +
                ((event.clientY - gesture.start.y) * img.clientHeight) / box.height,
            },
            img.clientWidth,
            img.clientHeight,
            img.naturalWidth,
            img.naturalHeight,
          ),
        );
      }}
      onPointerCancel={() => {
        drag.current = null;
        lastTap.current = null;
      }}
      onPointerUp={(event) => {
        const start = drag.current?.start;
        drag.current = null;
        if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) {
          return;
        }
        const last = lastTap.current;
        if (
          last &&
          event.timeStamp - last.time < 320 &&
          Math.hypot(last.x - start.x, last.y - start.y) < 32
        ) {
          lastTap.current = null;
          onZoom(!zoomed);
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
          transform: zoomed ? `translate(${pan.x}px,${pan.y}px) scale(${zoom})` : undefined,
        }}
        onLoad={() => setStatus("ready")}
        onError={() => setStatus("failed")}
      />
    </div>
  );
}

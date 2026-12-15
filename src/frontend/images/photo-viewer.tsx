import { Toolbar } from "../foundation/toolbar.tsx";
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { GalleryPhoto } from "./gallery-photo.tsx";
import { gallerySourceLabels, type GallerySource } from "../../apps/gallery/public.ts";
import { ZoomPhoto } from "./zoom-photo.tsx";
import { Button } from "../foundation/button.tsx";
import { PageVisible } from "../foundation/navigation-stack.tsx";
import { NavBar, NavBarActionGroup } from "../foundation/nav-bar.tsx";
import { Page } from "../foundation/page.tsx";

const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// Keep nearby snap points ready while the native touch scroll is advancing the window.
const SNAP_OVERSCAN = 4;

type Photo = { imagePath: string; description?: string; source?: GallerySource; savedAt?: string };

export function PhotoViewer({
  photos: images,
  backLabel = "返回",
  onEdit,
  editDisabled,
  initialIndex,
  active,
  onBack,
}: {
  photos: readonly Photo[];
  backLabel?: string;
  onEdit?(index: number): void;
  editDisabled?: boolean;
  initialIndex: number;
  active: boolean;
  onBack: () => void;
}) {
  const visible = useContext(PageVisible);
  const track = useRef<HTMLDivElement>(null);
  const alignedWidth = useRef(0);
  const [index, setIndex] = useState(initialIndex);
  const [zoomed, setZoomed] = useState(false);
  const [details, setDetails] = useState(false);
  const indexRef = useRef(initialIndex);
  indexRef.current = index;

  useLayoutEffect(() => {
    const element = track.current;
    if (!element) {
      return;
    }
    alignedWidth.current = element.clientWidth;
    element.scrollTo({ left: initialIndex * alignedWidth.current, behavior: "auto" });
  }, [initialIndex]);

  useEffect(() => {
    const element = track.current;
    if (!element) {
      return;
    }
    // 机身缩放或窗口调整会改变页宽，保持当前图片对齐且不带动画。
    const observer = new ResizeObserver(() => {
      // 图片描述长度也会改变轨道高度，不打断正在进行的横向滑动。
      const width = element.clientWidth;
      if (width === alignedWidth.current) {
        return;
      }
      alignedWidth.current = width;
      if (!width) {
        return;
      }
      element.scrollTo({ left: indexRef.current * width, behavior: "auto" });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  function goTo(target: number, behavior: ScrollBehavior) {
    const element = track.current;
    if (!element) {
      return;
    }
    // 只由实际滚动位置更新当前页，避免平滑过渡中来回请求起点和终点的原图。
    element.scrollTo({ left: target * element.clientWidth, behavior });
  }

  function handleScroll() {
    const element = track.current;
    if (!element || !element.clientWidth || element.clientWidth !== alignedWidth.current) {
      return;
    }
    const nearest = Math.min(
      images.length - 1,
      Math.max(0, Math.round(element.scrollLeft / element.clientWidth)),
    );
    indexRef.current = nearest;
    if (nearest !== index) {
      setZoomed(false);
    }
    setIndex((previous) => (previous === nearest ? previous : nearest));
  }

  useEffect(() => {
    if (!active) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
      ) {
        return;
      }
      const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      if (!step) {
        return;
      }
      const next = Math.min(images.length - 1, Math.max(0, index + step));
      if (next === index) {
        return;
      }
      event.preventDefault();
      goTo(next, reduceMotion() ? "auto" : "smooth");
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [active, images.length, index]);

  const first = Math.max(0, index - SNAP_OVERSCAN);
  const end = Math.min(images.length, index + SNAP_OVERSCAN + 1);
  return (
    <Page
      layout="immersive"
      className="gallery-viewer-page"
      footer={
        <Toolbar variant="panel" className="gallery-viewer-controls">
          {images.length > 1 && (
            <Button aria-label="上一张" disabled={!index} onClick={() => goTo(index - 1, "auto")}>
              ‹
            </Button>
          )}
          <Button onClick={() => setZoomed(!zoomed)}>{zoomed ? "还原" : "放大"}</Button>
          {images.length > 1 && (
            <Button
              aria-label="下一张"
              disabled={index === images.length - 1}
              onClick={() => goTo(index + 1, "auto")}
            >
              ›
            </Button>
          )}
        </Toolbar>
      }
      navBar={
        <NavBar
          title={images.length > 1 ? `${index + 1} / ${images.length}` : "图片"}
          back={{ label: backLabel, onClick: onBack }}
          right={
            <NavBarActionGroup label="图片操作">
              {onEdit && (
                <Button disabled={editDisabled} onClick={() => onEdit(index)}>
                  编辑
                </Button>
              )}
              <Button aria-pressed={details} onClick={() => setDetails(!details)}>
                {details ? "收起" : "详情"}
              </Button>
            </NavBarActionGroup>
          }
        />
      }
    >
      <div
        ref={track}
        className="gallery-viewer-track"
        role="region"
        aria-label="原图浏览"
        onScroll={handleScroll}
        data-zoomed={zoomed || undefined}
      >
        {first > 0 ? <div aria-hidden="true" style={{ flex: `0 0 ${first * 100}%` }} /> : null}
        {images.slice(first, end).map((image, localIndex) => {
          const position = first + localIndex;
          return (
            <figure
              key={position}
              className="gallery-viewer-slide"
              aria-hidden={position !== index}
            >
              {visible && Math.abs(position - index) <= 1 ? (
                position === index ? (
                  <ZoomPhoto
                    key={position}
                    imagePath={image.imagePath}
                    description={image.description ?? "图片"}
                    zoomed={zoomed}
                    onZoom={setZoomed}
                  />
                ) : (
                  <GalleryPhoto path={image.imagePath} mode="neighbor" alt="" />
                )
              ) : null}
            </figure>
          );
        })}
        {end < images.length ? (
          <div aria-hidden="true" style={{ flex: `0 0 ${(images.length - end) * 100}%` }} />
        ) : null}
      </div>
      {details && <PhotoInfo key={index} image={images[index]!} />}
    </Page>
  );
}

function PhotoInfo({ image }: { image: Photo }) {
  return (
    <div className="gallery-viewer-caption">
      {image.description ? <p className="gallery-viewer-prompt">{image.description}</p> : null}
      {image.source && <p className="gallery-viewer-source">{gallerySourceLabels[image.source]}</p>}
      {image.savedAt && (
        <time className="gallery-viewer-time" dateTime={image.savedAt}>
          {new Date(image.savedAt).toLocaleString("zh-CN")}
        </time>
      )}
      {image.description ? <CopyPromptButton prompt={image.description} /> : null}
    </div>
  );
}

function CopyPromptButton({ prompt }: { prompt: string }) {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);
  const timer = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      window.clearTimeout(timer.current);
    };
  }, []);

  function show(next: "copied" | "failed") {
    window.clearTimeout(timer.current);
    setResult(next);
    timer.current = window.setTimeout(() => {
      timer.current = 0;
      setResult(null);
    }, 1600);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      if (mounted.current) {
        show("copied");
      }
    } catch {
      if (mounted.current) {
        show("failed");
      }
    }
  }

  return (
    <div className="gallery-viewer-copy">
      <Button onClick={() => void copy()}>复制描述</Button>
      {result === "copied" ? (
        <span className="gallery-viewer-copied" role="status">
          已复制
        </span>
      ) : null}
      {result === "failed" ? (
        <span className="gallery-viewer-copy-error" role="alert">
          复制失败，请长按选择描述。
        </span>
      ) : null}
    </div>
  );
}

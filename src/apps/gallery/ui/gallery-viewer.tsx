import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { GalleryPhoto } from "../../../frontend/images/gallery-photo.tsx";
import { galleryImageKey, gallerySourceLabels } from "../public.ts";
import type { GalleryImage } from "../public.ts";
import { Button } from "../../../frontend/foundation/button.tsx";
import { PageVisible } from "../../../frontend/foundation/navigation-stack.tsx";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";

const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// Keep nearby snap points ready while the native touch scroll is advancing the window.
const SNAP_OVERSCAN = 4;

export function GalleryViewer({
  images,
  initialIndex,
  active,
  onBack,
}: {
  images: readonly GalleryImage[];
  initialIndex: number;
  active: boolean;
  onBack: () => void;
}) {
  const visible = useContext(PageVisible);
  const track = useRef<HTMLDivElement>(null);
  const alignedWidth = useRef(0);
  const [index, setIndex] = useState(initialIndex);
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
      className="gallery-viewer-page"
      navBar={
        <NavBar
          title="图片"
          back={{ label: "图库", onClick: onBack }}
          right={
            <span className="gallery-viewer-count" role="status">
              {index + 1} / {images.length}
            </span>
          }
        />
      }
    >
      <div
        ref={track}
        className="gallery-viewer-track"
        role="region"
        aria-label="图片浏览"
        onScroll={handleScroll}
      >
        {first > 0 ? <div aria-hidden="true" style={{ flex: `0 0 ${first * 100}%` }} /> : null}
        {images.slice(first, end).map((image, localIndex) => {
          const position = first + localIndex;
          return (
            <figure key={galleryImageKey(image)} className="gallery-viewer-slide">
              {visible && Math.abs(position - index) <= 1 ? (
                <GallerySlide image={image} full={position === index} />
              ) : null}
            </figure>
          );
        })}
        {end < images.length ? (
          <div aria-hidden="true" style={{ flex: `0 0 ${(images.length - end) * 100}%` }} />
        ) : null}
      </div>
    </Page>
  );
}

function GallerySlide({ image, full }: { image: GalleryImage; full: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <>
      <div className="gallery-viewer-media">
        {failed ? (
          <span className="image-tile-missing">图片不可用</span>
        ) : (
          <GalleryPhoto
            path={image.imagePath}
            alt={image.description ?? gallerySourceLabels[image.source]}
            mode={full ? "full" : "neighbor"}
            onError={() => setFailed(true)}
          />
        )}
      </div>
      <figcaption className="gallery-viewer-caption">
        {image.description ? <p className="gallery-viewer-prompt">{image.description}</p> : null}
        <p className="gallery-viewer-source">{gallerySourceLabels[image.source]}</p>
        <time className="gallery-viewer-time" dateTime={image.savedAt}>
          {new Date(image.savedAt).toLocaleString("zh-CN")}
        </time>
        {image.description ? <CopyPromptButton prompt={image.description} /> : null}
      </figcaption>
    </>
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

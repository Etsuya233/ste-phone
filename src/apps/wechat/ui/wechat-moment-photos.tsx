import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "../../../frontend/foundation/button.tsx";
import { Icon } from "../../../frontend/foundation/icon.tsx";
import { NavBar, NavBarActionGroup } from "../../../frontend/foundation/nav-bar.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
import { GalleryPhoto } from "../../../frontend/images/gallery-photo.tsx";
import type { MomentMedia } from "../wechat-moments.ts";
import type { WechatPageProps } from "./wechat-page.tsx";

interface Photo {
  imagePath: string;
  description: string;
}

export function MomentPhoto({
  imagePath,
  description,
  mode,
}: Photo & { mode: "preview" | "detail" | "viewer" }) {
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  if (status === "failed") {
    return (
      <span className="wechat-photo-message">
        图片不可用
        {mode === "viewer" ? <Button onClick={() => setStatus("loading")}>重新加载</Button> : null}
      </span>
    );
  }
  return (
    <>
      {status === "loading" ? (
        <span className="wechat-photo-loading" aria-label="图片加载中" role="status" />
      ) : null}
      <GalleryPhoto
        className="wechat-moment-photo"
        mode={mode === "preview" ? "preview" : "full"}
        loading={mode === "viewer" ? "eager" : "lazy"}
        path={imagePath}
        alt={description}
        onLoad={() => setStatus("ready")}
        onError={() => setStatus("failed")}
      />
    </>
  );
}

export function WechatMomentPhotos({
  media,
  index,
  navigation,
}: Pick<WechatPageProps, "navigation"> & { media: MomentMedia; index: number }) {
  // 媒体位置包含视频、待配图以及重复图片，不能用图片路径反查当前页。
  const photos = media.flatMap((item, slot) =>
    item.type === "image" && item.image
      ? [{ slot, imagePath: item.image.imagePath, description: item.description }]
      : [],
  );
  return (
    <PhotoViewer
      navigation={navigation}
      photos={photos}
      initialIndex={photos.findIndex((photo) => photo.slot === index)}
    />
  );
}

function usePhotoTrack(initialIndex: number, count: number, active: boolean) {
  const [index, setIndex] = useState(initialIndex);
  const track = useRef<HTMLDivElement>(null);
  const current = useRef(initialIndex);
  const width = useRef(0);
  useLayoutEffect(() => {
    const element = track.current!;
    // 机型切换和后台恢复都会改变页宽，按当前图片重新对齐。
    function align() {
      width.current = element.clientWidth;
      if (width.current) {
        element.scrollLeft = current.current * width.current;
      }
    }
    align();
    const observer = new ResizeObserver(() => {
      if (width.current !== element.clientWidth) {
        align();
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [active]);

  const move = useCallback((step: number) => {
    const element = track.current!;
    // 到首尾时翻页按钮会禁用，将键盘焦点保留在当前查看器内。
    element.focus({ preventScroll: true });
    element.scrollLeft = (current.current + step) * element.clientWidth;
  }, []);

  useEffect(() => {
    if (!active || count < 2) {
      return;
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.altKey || event.metaKey || event.ctrlKey || event.defaultPrevented) {
        return;
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        move(event.key === "ArrowLeft" ? -1 : 1);
      }
    }
    const page = track.current!.closest<HTMLElement>(".ios-page")!;
    page.addEventListener("keydown", onKeyDown);
    return () => page.removeEventListener("keydown", onKeyDown);
  }, [active, count, move]);

  function onScroll() {
    const element = track.current!;
    if (!width.current || element.clientWidth !== width.current) {
      return;
    }
    const page = Math.round(element.scrollLeft / width.current);
    current.current = Math.max(0, Math.min(page, count - 1));
    setIndex(current.current);
  }
  return { index, track, move, onScroll };
}

export function PhotoViewer({
  navigation,
  photos,
  initialIndex,
}: Pick<WechatPageProps, "navigation"> & { photos: readonly Photo[]; initialIndex: number }) {
  const { index, track, move, onScroll } = usePhotoTrack(
    initialIndex,
    photos.length,
    navigation.current,
  );
  return (
    <Page
      className="wechat-photos-page"
      navBar={
        <NavBar
          title={photos.length > 1 ? `${index + 1} / ${photos.length}` : "图片"}
          back={{ label: "返回", onClick: navigation.pop }}
          right={
            photos.length > 1 ? (
              <NavBarActionGroup label="浏览图片">
                <Button aria-label="上一张" disabled={index === 0} onClick={() => move(-1)}>
                  <Icon>
                    <svg viewBox="0 0 24 24">
                      <path d="m15 5-7 7 7 7" />
                    </svg>
                  </Icon>
                </Button>
                <Button
                  aria-label="下一张"
                  disabled={index === photos.length - 1}
                  onClick={() => move(1)}
                >
                  <Icon>
                    <svg viewBox="0 0 24 24">
                      <path d="m9 5 7 7-7 7" />
                    </svg>
                  </Icon>
                </Button>
              </NavBarActionGroup>
            ) : null
          }
        />
      }
    >
      <div
        ref={track}
        className="wechat-photos-track"
        tabIndex={-1}
        role="region"
        aria-label="原图浏览"
        onScroll={onScroll}
      >
        {photos.map((photo, position) => (
          <div className="wechat-photo-slide" key={position} aria-hidden={position !== index}>
            {position === index ? (
              <MomentPhoto {...photo} mode="viewer" />
            ) : Math.abs(position - index) === 1 ? (
              <GalleryPhoto
                mode="neighbor"
                className="wechat-moment-photo"
                path={photo.imagePath}
                alt=""
              />
            ) : null}
          </div>
        ))}
      </div>
      <p className="wechat-photo-caption" key={index} aria-live="polite">
        {photos[index]!.description}
      </p>
    </Page>
  );
}

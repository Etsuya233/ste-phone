import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "../../../frontend/foundation/button.tsx";
import { NavBar, NavBarActionGroup } from "../../../frontend/foundation/nav-bar.tsx";
import { Icon } from "../../../frontend/foundation/icon.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
import { SegmentedControl } from "../../../frontend/foundation/segmented-control.tsx";
import { GalleryGroups } from "./gallery-groups.tsx";
import type { GalleryService } from "../gallery-service.ts";
import { gallerySourceLabels } from "../public.ts";
import type { GalleryFilter, GalleryImage } from "../public.ts";
import { photoAccept } from "../photo-storage.ts";
import { GalleryUploadAlert } from "./gallery-upload-alert.tsx";
import { useGalleryImages } from "../../../frontend/images/use-gallery-images.ts";

const filters = [
  { value: "all", label: "全部" },
  { value: "phone", label: gallerySourceLabels.phone },
  { value: "hub", label: gallerySourceLabels.hub },
] as const;

export function GalleryLibrary({
  active,
  gallery,
  onHome,
  onOpenPlayground,
  onOpenImage,
}: {
  active: boolean;
  gallery: GalleryService;
  onHome: () => void;
  onOpenPlayground: () => void;
  onOpenImage: (images: readonly GalleryImage[], index: number) => void;
}) {
  const [filter, setFilter] = useState<GalleryFilter>("all");
  const { images, errors, ready, loading, refresh } = useGalleryImages(gallery, active, filter);
  const hubUnavailable = errors.some(({ source }) => source === "hub");
  const localOnly = filter === "all" && hubUnavailable && errors.length === 1;
  const upload = useSyncExternalStore(gallery.subscribeUpload, gallery.getUploadState);
  const input = useRef<HTMLInputElement>(null);
  const previousScroll = useRef<{
    top: number;
    tile: HTMLElement | null;
    tileTop: number;
  } | null>(null);

  // 导航页跨应用隐藏后，WebView 可能重置滚动层。在返回图库时还原打开照片前的位置。
  useLayoutEffect(() => {
    const content = input.current?.closest(".ios-page-content");
    if (active && content && previousScroll.current !== null) {
      const { top, tile, tileTop } = previousScroll.current;
      // The full grid has its new dimensions by the time the page becomes visible again.
      const moved = tile?.isConnected
        ? tile.offsetTop + tile.parentElement!.offsetTop - tileTop
        : 0;
      content.scrollTop = top + moved;
      previousScroll.current = null;
    }
  }, [active]);

  useEffect(() => {
    if (active && filter !== "hub") {
      return gallery.subscribePhotos(() => void refresh());
    }
  }, [active, filter, gallery, refresh]);

  return (
    <>
      <Page
        className="gallery-page"
        inert={upload.status !== "idle"}
        navBar={
          <NavBar
            title="图库"
            back={{ label: "主屏幕", onClick: onHome }}
            right={
              <NavBarActionGroup label="图库操作">
                <Button
                  aria-label="刷新图库"
                  title="刷新图库"
                  disabled={loading}
                  onClick={() => void refresh({ refresh: true })}
                >
                  <Icon>
                    <svg viewBox="0 0 24 24">
                      <path d="M20 7v5h-5M19.4 12a7.5 7.5 0 1 0-1.9 5.2" />
                    </svg>
                  </Icon>
                </Button>
                <Button
                  aria-label="上传到手机图库"
                  title="上传到手机图库"
                  onClick={() => input.current!.click()}
                >
                  <Icon>
                    <svg viewBox="0 0 24 24">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                  </Icon>
                </Button>
              </NavBarActionGroup>
            }
          />
        }
      >
        <input
          ref={input}
          type="file"
          accept={photoAccept}
          multiple
          hidden
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files!);
            event.currentTarget.value = "";
            if (files.length > 0) {
              setFilter("phone");
              void gallery.startUpload(files);
            }
          }}
        />
        <div className="gallery-filters">
          <SegmentedControl
            label="图片来源"
            value={filter}
            onValueChange={setFilter}
            options={filters}
          />
        </div>
        {errors
          .filter(({ source }) => source !== "hub" || filter === "hub")
          .map(({ source, message }) => (
            <p key={source} className="gallery-notice" role="alert">
              {gallerySourceLabels[source]}：{message}
            </p>
          ))}
        {localOnly && images.length > 0 && !loading && (
          <p className="gallery-refreshing" role="status">
            本机图库可用，可继续上传照片。
          </p>
        )}
        {loading && ready ? (
          <p className="gallery-refreshing" role="status">
            正在刷新…
          </p>
        ) : null}
        {loading && !ready ? <GallerySkeleton /> : null}
        {!loading && images.length === 0 ? (
          <div className="gallery-empty">
            <p className="image-message" role="status">
              {localOnly
                ? "本机图库可用，上传第一张照片吧。"
                : errors.length
                  ? "暂时没有可显示的照片。"
                  : "图库还没有图片。"}
            </p>
            {filter !== "hub" || errors.length > 0 ? (
              <Button variant="filled" onClick={() => input.current!.click()}>
                上传照片
              </Button>
            ) : null}
            {filter !== "phone" && !hubUnavailable ? (
              <Button onClick={onOpenPlayground}>去图乐园</Button>
            ) : null}
          </div>
        ) : null}
        <GalleryGroups
          active={active}
          images={images}
          onOpenImage={(photos, index) => {
            const content = input.current!.closest(".ios-page-content")!;
            const root = content.getRootNode() as ShadowRoot;
            const tile = root.activeElement?.closest<HTMLElement>("[data-photo-key]") ?? null;
            previousScroll.current = {
              top: content.scrollTop,
              tile,
              tileTop: tile ? tile.offsetTop + tile.parentElement!.offsetTop : 0,
            };
            onOpenImage(photos, index);
          }}
        />
      </Page>
      {upload.status === "idle" ? null : (
        <GalleryUploadAlert gallery={gallery} state={upload} active={active} />
      )}
    </>
  );
}

function GallerySkeleton() {
  return (
    <>
      <p className="gallery-sr-only" role="status">
        正在读取图片…
      </p>
      <div className="gallery-skeleton" aria-hidden="true">
        {Array.from({ length: 9 }, (_, index) => (
          <span key={index} />
        ))}
      </div>
    </>
  );
}

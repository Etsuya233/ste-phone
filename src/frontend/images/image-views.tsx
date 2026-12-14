import { useCallback, useContext, useState } from "react";
import { GalleryPhoto } from "./gallery-photo.tsx";
import type { ImageRecord } from "../../core/image-hub/public.ts";
import { galleryImageKey, gallerySourceLabels } from "../../apps/gallery/public.ts";
import type { GalleryImage } from "../../apps/gallery/public.ts";
import { PageVisible } from "../foundation/navigation-stack.tsx";
import { NavBar } from "../foundation/nav-bar.tsx";
import { Page } from "../foundation/page.tsx";

// 每个滚动区域共用一个观察器。按钮保留尺寸和焦点，仅挂载可视区及相邻一行的图片。
const observers = new WeakMap<Element, IntersectionObserver>();
const listeners = new WeakMap<Element, (visible: boolean) => void>();

function observeTile(button: HTMLButtonElement, setVisible: (visible: boolean) => void) {
  const root = button.closest(".ios-page-content") ?? document.documentElement;
  let observer = observers.get(root);
  if (!observer) {
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          listeners.get(entry.target)?.(entry.isIntersecting);
        }
      },
      { root, rootMargin: "100px 0px" },
    );
    observers.set(root, observer);
  }
  listeners.set(button, setVisible);
  observer.observe(button);
  return () => {
    observer.unobserve(button);
    listeners.delete(button);
  };
}

/** 缩略图读取失败时显示占位，不把浏览器裂图带进列表。 */
export function ImageTile({
  image,
  selected,
  onOpen,
  tabIndex,
}: {
  image: GalleryImage;
  selected: boolean;
  onOpen: (image: GalleryImage, button: HTMLButtonElement) => void;
  tabIndex?: number;
}) {
  const [failed, setFailed] = useState(false);
  const [nearby, setNearby] = useState(false);
  const visible = useContext(PageVisible);
  const observe = useCallback((button: HTMLButtonElement | null) => {
    if (button) {
      return observeTile(button, setNearby);
    }
  }, []);
  const description = image.description || gallerySourceLabels[image.source];
  const label = description.length > 40 ? `${description.slice(0, 40)}…` : description;
  return (
    <button
      ref={observe}
      type="button"
      tabIndex={tabIndex}
      onClick={(event) => onOpen(image, event.currentTarget)}
      aria-label={`查看图片：${label}${selected ? "（当前配图）" : ""}`}
    >
      {failed ? (
        <span className="image-tile-missing">图片不可用</span>
      ) : visible && nearby ? (
        <GalleryPhoto
          path={image.imagePath}
          alt={label}
          loading="eager"
          onError={() => setFailed(true)}
        />
      ) : null}
      {selected ? <span className="image-tile-current">当前</span> : null}
    </button>
  );
}

export function ImageGrid({
  images,
  onOpen,
  empty,
  selectedKey,
}: {
  images: readonly GalleryImage[];
  onOpen: (image: GalleryImage) => void;
  empty: string;
  selectedKey?: string;
}) {
  if (images.length === 0) {
    return (
      <p className="image-message" role="status">
        {empty}
      </p>
    );
  }
  return (
    <ul className="image-grid" aria-label="图片列表">
      {images.map((image) => (
        <li key={galleryImageKey(image)}>
          <ImageTile
            image={image}
            selected={galleryImageKey(image) === selectedKey}
            onOpen={onOpen}
          />
        </li>
      ))}
    </ul>
  );
}

export function ImageDetail({
  image,
  backLabel,
  onBack,
}: {
  image: ImageRecord;
  backLabel: string;
  onBack: () => void;
}) {
  return (
    <Page
      className="image-page"
      navBar={<NavBar title="图片" back={{ label: backLabel, onClick: onBack }} />}
    >
      <figure className="image-detail">
        <GalleryPhoto mode="full" path={image.imagePath} alt={image.prompt} />
        <figcaption>{image.prompt}</figcaption>
      </figure>
      <p className="image-message">{new Date(image.savedAt).toLocaleString()}</p>
    </Page>
  );
}

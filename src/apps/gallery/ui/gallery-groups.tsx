import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, PropsWithChildren } from "react";
import { ImageGrid, ImageTile } from "../../../frontend/images/image-views.tsx";
import { groupImagesBySavedAt, type GalleryImageGroup } from "../gallery-groups.ts";
import type { GalleryImage } from "../public.ts";
import { galleryImageKey } from "../public.ts";
import { GALLERY_COLUMNS, useGalleryWindow } from "./use-gallery-window.ts";

const VIRTUAL_THRESHOLD = 60;

export function GalleryGroups({
  images,
  active,
  onOpenImage,
}: {
  images: readonly GalleryImage[];
  active: boolean;
  onOpenImage: (images: readonly GalleryImage[], index: number) => void;
}) {
  const groups = useMemo(() => groupImagesBySavedAt(images, new Date()), [images, active]);
  const viewerIndices = useMemo(
    () => new Map(images.map((image, index) => [galleryImageKey(image), index])),
    [images],
  );
  const open = (image: GalleryImage) =>
    onOpenImage(images, viewerIndices.get(galleryImageKey(image))!);
  if (images.length <= VIRTUAL_THRESHOLD) {
    return groups.map((group) => (
      <GallerySection key={group.key} group={group}>
        <ImageGrid images={group.images} empty="" onOpen={open} />
      </GallerySection>
    ));
  }
  return <WindowedGalleryGroups groups={groups} active={active} onOpen={open} />;
}

function GallerySection({ group, children }: PropsWithChildren<{ group: GalleryImageGroup }>) {
  return (
    <section className="gallery-group" aria-labelledby={`gallery-group-${group.key}`}>
      <h2 id={`gallery-group-${group.key}`} className="gallery-group-title">
        {group.title}
      </h2>
      {children}
    </section>
  );
}

function WindowedGalleryGroups({
  groups,
  active,
  onOpen,
}: {
  groups: readonly GalleryImageGroup[];
  active: boolean;
  onOpen: (image: GalleryImage) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [focusedKey, setFocusedKey] = useState<string>();
  const pendingFocus = useRef<number | null>(null);
  const windows = useGalleryWindow(container, groups, active);
  const positions = useMemo(
    () =>
      new Map(
        groups
          .flatMap(({ images }) => images)
          .map((image, index) => [galleryImageKey(image), index]),
      ),
    [groups],
  );
  const focusedPosition = focusedKey === undefined ? -1 : (positions.get(focusedKey) ?? -1);

  useLayoutEffect(() => {
    const index = pendingFocus.current;
    if (!active || index === null) {
      return;
    }
    pendingFocus.current = null;
    const button = container.current!.querySelector<HTMLButtonElement>(
      `[data-photo-index="${index}"] button`,
    );
    // Resize and refresh can change which photo occupies the pending position.
    if (button) {
      focusGalleryPhoto(button);
    }
  });

  let offset = 0;
  return (
    <div
      ref={container}
      onFocus={(event) => {
        const tile = (event.target as HTMLElement).closest<HTMLElement>("[data-photo-key]");
        if (tile) {
          setFocusedKey(tile.dataset.photoKey);
        }
      }}
      onKeyDown={(event) => {
        const tile = (event.target as HTMLElement).closest<HTMLElement>("[data-photo-index]");
        if (!tile) {
          return;
        }
        const target = keyboardTarget(event, groups, Number(tile.dataset.photoIndex));
        if (!target) {
          return;
        }
        event.preventDefault();
        pendingFocus.current = target.index;
        setFocusedKey(galleryImageKey(target.image));
      }}
    >
      {groups.map((group) => {
        const groupOffset = offset;
        offset += group.images.length;
        return (
          <GallerySection key={group.key} group={group}>
            <WindowedGalleryList
              group={group}
              offset={groupOffset}
              first={windows[group.key]?.first ?? 0}
              end={windows[group.key]?.end ?? 0}
              focused={focusedPosition - groupOffset}
              onOpen={onOpen}
            />
          </GallerySection>
        );
      })}
    </div>
  );
}

function WindowedGalleryList({
  group,
  offset,
  first,
  end,
  focused,
  onOpen,
}: {
  group: GalleryImageGroup;
  offset: number;
  first: number;
  end: number;
  focused: number;
  onOpen: (image: GalleryImage) => void;
}) {
  const count = group.images.length;
  const positions = Array.from(
    { length: Math.max(0, Math.min(count, end) - first) },
    (_, index) => first + index,
  );
  // Keep the original button available for focus restoration after viewing a photo.
  if (focused >= 0 && focused < first && focused < count) {
    positions.unshift(focused);
  } else if (focused >= 0 && focused >= end && focused < count) {
    positions.push(focused);
  }
  return (
    <ul
      className="image-grid gallery-windowed-grid"
      aria-label="图片列表"
      role="list"
      data-gallery-group={group.key}
      style={{ "--gallery-rows": Math.ceil(count / GALLERY_COLUMNS) } as CSSProperties}
    >
      {positions.map((index) => {
        const image = group.images[index]!;
        const key = galleryImageKey(image);
        return (
          <li
            key={key}
            aria-posinset={index + 1}
            aria-setsize={count}
            data-photo-index={offset + index}
            data-photo-key={key}
            style={
              {
                "--gallery-row": Math.floor(index / GALLERY_COLUMNS),
                "--gallery-column": index % GALLERY_COLUMNS,
              } as CSSProperties
            }
          >
            <ImageTile
              image={image}
              selected={false}
              tabIndex={index < first || index >= end ? -1 : undefined}
              onOpen={(photo, button) => {
                // Some browsers do not focus buttons on pointer clicks.
                button.focus({ preventScroll: true });
                onOpen(photo);
              }}
            />
          </li>
        );
      })}
    </ul>
  );
}

function focusGalleryPhoto(button: HTMLButtonElement) {
  const list = button.closest<HTMLElement>(".gallery-windowed-grid")!;
  const item = button.parentElement!;
  const scroll = list.closest<HTMLElement>(".ios-page-content")!;
  const top = list.offsetTop + item.offsetTop;
  const bottom = top + item.offsetHeight;
  const { scrollPaddingTop, scrollPaddingBottom } = getComputedStyle(scroll);
  const viewportTop = parseFloat(scrollPaddingTop);
  const viewportBottom = scroll.clientHeight - parseFloat(scrollPaddingBottom);
  if (top < scroll.scrollTop + viewportTop) {
    scroll.scrollTop = top - viewportTop;
  } else if (bottom > scroll.scrollTop + viewportBottom) {
    scroll.scrollTop = bottom - viewportBottom;
  }
  button.focus({ preventScroll: true });
}

function keyboardTarget(
  event: KeyboardEvent,
  groups: readonly GalleryImageGroup[],
  current: number,
) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) {
    return;
  }
  let offset = 0;
  const groupIndex = groups.findIndex(({ images }) => {
    if (current < offset + images.length) {
      return true;
    }
    offset += images.length;
    return false;
  });
  const group = groups[groupIndex]!;
  const local = current - offset;
  const column = local % GALLERY_COLUMNS;
  let target: number;
  switch (event.key) {
    case "Tab":
      target = current + (event.shiftKey ? -1 : 1);
      break;
    case "ArrowRight":
      target = current + 1;
      break;
    case "ArrowLeft":
      target = current - 1;
      break;
    case "ArrowDown": {
      const nextRow = local - column + GALLERY_COLUMNS;
      const nextGroup = groups[groupIndex + 1];
      if (nextRow >= group.images.length && !nextGroup) {
        return;
      }
      target =
        nextRow < group.images.length
          ? offset + Math.min(nextRow + column, group.images.length - 1)
          : offset + group.images.length + Math.min(column, nextGroup!.images.length - 1);
      break;
    }
    case "ArrowUp": {
      const previousGroup = groups[groupIndex - 1];
      if (local >= GALLERY_COLUMNS) {
        target = current - GALLERY_COLUMNS;
      } else if (previousGroup) {
        target =
          offset - Math.max(1, ((previousGroup.images.length - 1) % GALLERY_COLUMNS) + 1 - column);
      } else {
        return;
      }
      break;
    }
    default:
      return;
  }
  let remaining = target;
  for (const { images } of groups) {
    if (remaining < images.length) {
      const image = images[remaining];
      return image ? { image, index: target } : undefined;
    }
    remaining -= images.length;
  }
}

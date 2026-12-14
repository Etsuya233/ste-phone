import { useLayoutEffect, useState } from "react";
import type { RefObject } from "react";
import type { GalleryGroupKey, GalleryImageGroup } from "../gallery-groups.ts";

export const GALLERY_COLUMNS = 3;
const OVERSCAN_ROWS = 2;

type GalleryWindow = { first: number; end: number };

export function useGalleryWindow(
  container: RefObject<HTMLDivElement | null>,
  groups: readonly GalleryImageGroup[],
  active: boolean,
) {
  const [windows, setWindows] = useState<Partial<Record<GalleryGroupKey, GalleryWindow>>>({});
  useLayoutEffect(() => {
    if (!active) {
      return;
    }
    const root = container.current!;
    const scroll = root.closest<HTMLElement>(".ios-page-content")!;
    const lists = Array.from(root.querySelectorAll<HTMLElement>("[data-gallery-group]"));
    let frame = 0;

    function measure() {
      frame = 0;
      if (!scroll.clientHeight) {
        return;
      }
      const { scrollPaddingTop, scrollPaddingBottom } = getComputedStyle(scroll);
      const top = scroll.scrollTop + parseFloat(scrollPaddingTop);
      const bottom = scroll.scrollTop + scroll.clientHeight - parseFloat(scrollPaddingBottom);
      const next = Object.fromEntries(
        lists.map((list, index) => {
          const group = groups[index]!;
          const rows = Math.ceil(group.images.length / GALLERY_COLUMNS);
          // The list is positioned against the scrolling page, in unscaled layout pixels.
          const gap = parseFloat(getComputedStyle(list).columnGap);
          const pitch = (list.offsetHeight + gap) / rows;
          return [
            group.key,
            galleryWindow(
              top - list.offsetTop,
              bottom - list.offsetTop,
              pitch,
              group.images.length,
            ),
          ];
        }),
      );
      setWindows((previous) =>
        groups.every(
          ({ key }) =>
            previous[key]?.first === next[key]?.first && previous[key]?.end === next[key]?.end,
        )
          ? previous
          : next,
      );
    }

    function schedule() {
      if (!frame) {
        frame = requestAnimationFrame(measure);
      }
    }

    measure();
    const observer = new ResizeObserver(schedule);
    observer.observe(scroll);
    for (const element of scroll.children) {
      observer.observe(element);
    }
    for (const list of lists) {
      observer.observe(list, { box: "border-box" });
    }
    scroll.addEventListener("scroll", schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      scroll.removeEventListener("scroll", schedule);
    };
  }, [active, container, groups]);
  return windows;
}

export function galleryWindow(
  top: number,
  bottom: number,
  pitch: number,
  count: number,
): GalleryWindow {
  const first = Math.min(
    count,
    Math.max(0, Math.floor(top / pitch) - OVERSCAN_ROWS) * GALLERY_COLUMNS,
  );
  const end = Math.min(
    count,
    Math.max(0, Math.ceil(bottom / pitch) + OVERSCAN_ROWS) * GALLERY_COLUMNS,
  );
  return { first, end };
}

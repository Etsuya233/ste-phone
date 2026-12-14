import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { PageVisible } from "./navigation-stack.tsx";

interface PageListProps<T> {
  items: readonly T[];
  label: string;
  estimate: number;
  className?: string;
  revealId?: string | null;
  children: (item: T) => ReactNode;
}

/** Keep short lists in normal flow and preserve native Tab order. */
export function PageList<T extends { id: string }>(props: PageListProps<T>) {
  const { items, children, label, className } = props;
  if (items.length > 60) {
    return <VirtualPageList {...props} />;
  }
  return (
    <ul className={`page-list ${className ?? ""}`} aria-label={label}>
      {items.map((item) => (
        <li key={item.id}>{children(item)}</li>
      ))}
    </ul>
  );
}

function VirtualPageList<T extends { id: string }>({
  items,
  label,
  estimate,
  className,
  revealId,
  children,
}: PageListProps<T>) {
  const list = useRef<HTMLUListElement>(null);
  const visible = useContext(PageVisible);
  const [margin, setMargin] = useState(0);
  const [focusId, setFocusId] = useState<string>();
  const key = useCallback((index: number) => items[index]!.id, [items]);
  // Pin the initiating button for NavigationStack focus restoration, and allow a
  // newly published item to be scrolled into view even from deep in the feed.
  const pinned = useMemo(
    () => [focusId, revealId].map((id) => (id ? items.findIndex((item) => item.id === id) : -1)),
    [items, focusId, revealId],
  );
  const rangeExtractor = useCallback(
    (range: Parameters<typeof defaultRangeExtractor>[0]) => {
      const indices = defaultRangeExtractor(range);
      for (const index of pinned) {
        if (index >= 0 && !indices.includes(index)) {
          indices.push(index);
        }
      }
      return indices.sort((a, b) => a - b);
    },
    [pinned],
  );
  const virtualizer = useVirtualizer<HTMLElement, HTMLLIElement>({
    count: items.length,
    getItemKey: key,
    getScrollElement: () =>
      visible ? (list.current?.closest<HTMLElement>(".ios-page-content") ?? null) : null,
    estimateSize: () => estimate,
    rangeExtractor,
    scrollMargin: margin,
    useCachedMeasurements: !visible,
    overscan: 5,
  });
  useLayoutEffect(() => {
    // Page headers, filters and feedback share the same scroll container.
    if (visible) {
      setMargin(list.current!.offsetTop);
    }
  }, [visible, children]);
  return (
    <ul
      ref={list}
      className={`page-list page-list--virtual ${className ?? ""}`}
      aria-label={label}
      style={{ height: virtualizer.getTotalSize() }}
    >
      {virtualizer.getVirtualItems().map(({ index, start }) => {
        const item = items[index]!;
        return (
          <li
            key={item.id}
            ref={virtualizer.measureElement}
            data-index={index}
            aria-posinset={index + 1}
            aria-setsize={items.length}
            onFocusCapture={() => setFocusId(item.id)}
            style={{ top: start - margin }}
          >
            {children(item)}
          </li>
        );
      })}
    </ul>
  );
}

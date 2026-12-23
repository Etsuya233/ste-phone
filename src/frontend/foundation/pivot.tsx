import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useSystemMotion } from "../system/system-motion.tsx";
import { bindPivotSwipe } from "./pivot-swipe.ts";
import type { Tabs } from "./toolbar.tsx";

const timing = { duration: 255, easing: "cubic-bezier(.17,.78,.24,1)" };

export function Pivot<T extends string>({
  label,
  items,
  value,
  onSelect,
  preview,
}: Tabs<T> & { preview?: (tab: T) => ReactNode }) {
  const [neighbor, setNeighbor] = useState<T | null>(null);
  const adjacent = useRef<HTMLDivElement>(null);
  const interactive = !!preview && items.length > 1;
  const track = useRef<HTMLDivElement>(null);
  const enabled = useSystemMotion();
  const index = items.findIndex((item) => item.name === value);
  const ordered = [...items.slice(index), ...items.slice(0, index)];
  const previous = ordered.at(-1)!;
  const pending = useRef<{ title: number; content: number; focus: boolean } | null>(null);

  // The leading, noninteractive copy reveals the previous label during a right drag.
  // Measure label positions before rotation, then animate the controlled selection into place.
  function select(step: number, offset = 0, focus = false) {
    const rail = track.current!;
    const next = rail.children.item(step + 1) as HTMLElement;
    const shift = next.offsetLeft - (rail.children[1] as HTMLElement).offsetLeft;
    pending.current = {
      title: shift + offset,
      content: interactive
        ? Math.sign(step) * rail.parentElement!.clientWidth + offset * 1.55
        : Math.sign(step) * rail.clientWidth * 0.42,
      focus,
    };
    onSelect(items[(index + step + items.length) % items.length]!.name);
  }

  useLayoutEffect(() => {
    const rail = track.current!;
    const page = rail.closest<HTMLElement>(".ios-page")!;
    const content = page.querySelector<HTMLElement>(":scope > .ios-page-content")!;
    let animations: Animation[] = [];
    function settle(title: number, body: number) {
      if (!enabled) {
        return;
      }
      animations = [
        rail.animate([{ translate: title + "px" }, { translate: "0px" }], timing),
        content.animate([{ translate: body + "px" }, { translate: "0px" }], timing),
      ];
    }
    const move = pending.current;
    if (move) {
      pending.current = null;
      if (!interactive) {
        content.scrollTop = 0;
      }
      settle(move.title, move.content);
      if (move.focus) {
        (rail.children[1] as HTMLElement).focus({ preventScroll: true });
      }
    }
    let offset = 0;
    function clear() {
      rail.style.removeProperty("translate");
      content.style.removeProperty("translate");
      page.style.removeProperty("--pivot-neighbor-x");
    }
    const stop = bindPivotSwipe(page, {
      drag(dx) {
        if (!enabled) {
          return;
        }
        for (const animation of animations.splice(0)) {
          animation.cancel();
        }
        // 内容跟手，标题用较短的位移。只有支持预览的页面会渲染相邻内容。
        const drag = Math.max(-page.clientWidth, Math.min(page.clientWidth, dx));
        offset = interactive ? drag / 1.55 : drag * 0.38;
        rail.style.translate = offset + "px";
        content.style.translate = offset * 1.55 + "px";
        if (interactive) {
          setNeighbor(drag < 0 ? ordered[1]!.name : previous.name);
          page.style.setProperty(
            "--pivot-neighbor-x",
            drag + (drag < 0 ? 1 : -1) * page.clientWidth + "px",
          );
        }
      },
      finish(step) {
        const neighborX = page.style.getPropertyValue("--pivot-neighbor-x");
        clear();
        if (step) {
          setNeighbor(null);
          select(step, offset);
        } else {
          settle(offset, offset * 1.55);
          if (adjacent.current && neighborX) {
            const leave = adjacent.current.animate(
              [{ translate: neighborX }, { translate: offset < 0 ? "100%" : "-100%" }],
              timing,
            );
            leave.onfinish = () => setNeighbor(null);
            animations.push(leave);
          } else {
            setNeighbor(null);
          }
        }
        offset = 0;
      },
    });
    return () => {
      stop();
      clear();
      setNeighbor(null);
      for (const animation of animations) {
        animation.cancel();
      }
    };
  }, [enabled, value, items, onSelect, interactive, previous.name]);

  return (
    <>
      <nav
        className="pivot"
        aria-label={label}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
            return;
          }
          event.preventDefault();
          select(event.key === "ArrowRight" ? 1 : -1, 0, true);
        }}
      >
        <div className="pivot-track" ref={track}>
          <span aria-hidden="true">{previous.pivotLabel ?? previous.name}</span>
          {ordered.map(({ name, pivotLabel }, step) => (
            <button
              type="button"
              key={name}
              aria-current={step === 0 ? "page" : undefined}
              tabIndex={step === 0 ? 0 : -1}
              onClick={(event) => {
                if (step) {
                  select(step, 0, event.detail === 0);
                }
              }}
            >
              {pivotLabel ?? name}
            </button>
          ))}
        </div>
      </nav>
      {neighbor && preview && (
        <div ref={adjacent} className="pivot-preview" inert aria-hidden="true">
          {preview(neighbor)}
        </div>
      )}
    </>
  );
}

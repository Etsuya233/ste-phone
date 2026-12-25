import { useEffect, useState, useRef } from "react";
import type { HomeContent, HomeItem } from "../../../core/launcher/home-content.ts";
import { appCatalog } from "../../../core/launcher/catalog.ts";
import type { Tile } from "../../../core/launcher/tiles.ts";
import { useSystemMotion } from "../../system/system-motion.tsx";
import { MetroGlyph } from "../../system/metro-glyph.tsx";

type Turns = Set<() => void>;
// One clock for the entire desktop. A turn advances just one visible tile.
export function useTileTurns(enabled: boolean) {
  const [turns] = useState<Turns>(() => new Set());
  useEffect(() => {
    if (!enabled) {
      return;
    }
    const timer = setInterval(() => {
      const next = turns.values().next().value;
      if (next) {
        turns.delete(next);
        turns.add(next);
        next();
      }
    }, 3400);
    return () => clearInterval(timer);
  }, [enabled, turns]);
  return turns;
}

function useTileItems(source: HomeContent | undefined, active: boolean, turns: Turns) {
  const [items, setItems] = useState<readonly HomeItem[]>([]);
  const [index, setIndex] = useState(0);
  const element = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!active || !source) {
      setItems([]);
      return;
    }
    return source((next) => {
      setIndex(0);
      setItems(next);
    });
  }, [source, active]);
  const photo = !!items[0]?.image;
  const motion = useSystemMotion();
  useEffect(() => {
    if (!motion || !items.length || (photo && items.length === 1)) {
      return;
    }
    const advance = () => setIndex((i) => (i + 1) % (items.length + (photo ? 0 : 1)));
    const observer = new IntersectionObserver(([entry]) => {
      if (entry!.isIntersecting) {
        turns.add(advance);
      } else {
        turns.delete(advance);
      }
    });
    observer.observe(element.current!);
    return () => {
      observer.disconnect();
      turns.delete(advance);
    };
  }, [items.length, photo, turns, motion]);
  return { element, item: source ? items[motion ? index : 0] : undefined, index };
}
interface FaceProps {
  tile: Tile;
  source?: HomeContent;
  active: boolean;
  turns: Turns;
}
export function MetroFace({ tile, source, active, turns }: FaceProps) {
  const { element, item, index } = useTileItems(
    tile.live !== false && tile.size !== "small" ? source : undefined,
    active,
    turns,
  );
  return (
    <span className="metro-face" ref={element} aria-hidden="true">
      <MetroFaceContent tile={tile} item={item} index={index} />
    </span>
  );
}

export function MetroFaceContent({
  tile,
  item,
  index,
}: {
  tile: Tile;
  item?: HomeItem;
  index?: number;
}) {
  return (
    <>
      {item ? (
        <span key={index} className={item.image ? "metro-photo" : "metro-preview"}>
          {item.image && <img src={item.image} alt="" draggable={false} />}
          {item.avatar && (
            <img className="metro-avatar" src={item.avatar} alt="" draggable={false} />
          )}
          {item.title && <strong>{item.title}</strong>}
          {item.text && <span>{item.text}</span>}
        </span>
      ) : (
        <span className="metro-symbol">
          <MetroGlyph app={tile.app} />
        </span>
      )}
      {tile.size !== "small" && (
        <span className="metro-label">
          {item && <MetroGlyph app={tile.app} />}
          {appCatalog[tile.app].name}
        </span>
      )}
    </>
  );
}

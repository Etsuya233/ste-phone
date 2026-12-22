import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSystemMotionEnabled } from "../../../frontend/system/system-motion.tsx";
import type { PokerGame } from "../domain.ts";
import { formatPlay, PlayedHand } from "./playing-card.tsx";
import { playStackEntries } from "./rounds.ts";
import type { Playback } from "./use-table-playback.ts";

function actorName(game: PokerGame, seat: number) {
  return seat === game.human ? "你" : game.players[seat]!.name;
}

/** 可上下滑动的 3D 透视出牌堆：上方旧牌按景深缩小微仰，滑至焦点平滑放大，滚到底部自动跟随。 */
export function PlayDeck({ game, playback }: { game: PokerGame; playback: Playback }) {
  const { table } = game;
  const { move, moving, gathering } = playback;
  const motion = useSystemMotionEnabled(true);
  const seq = move?.seq ?? 0;

  const entries = useMemo(
    () => playStackEntries(table.events, seq, gathering),
    [table.events, seq, gathering],
  );

  const lastEntry = entries.at(-1);
  const showFreeCard = !!lastEntry?.cleared && !gathering;
  const nextRound = (lastEntry?.round ?? 0) + 1;

  const scrollerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const followingRef = useRef(true);
  const autoScrollUntilRef = useRef(0);
  const lastScrollHeightRef = useRef(0);
  const [following, setFollowing] = useState(true);
  const rafRef = useRef(0);
  const mountedRef = useRef(false);

  const applyDepth = useCallback(() => {
    const scroller = scrollerRef.current;
    const track = trackRef.current;
    if (!scroller || !track) {
      return;
    }
    const items = Array.from(track.children) as HTMLElement[];
    if (!items.length) {
      return;
    }
    const viewH = scroller.clientHeight;
    if (viewH <= 0) {
      return;
    }
    const scrollTop = scroller.scrollTop;
    const maxScroll = Math.max(0, scroller.scrollHeight - viewH);

    // 批量读取 transform 无关的布局坐标，避免读写交错导致重排抖动。
    const centers = items.map((el) => el.offsetTop + el.offsetHeight * 0.5 - scrollTop);
    let focalY: number;
    if (maxScroll <= 2) {
      focalY = centers.at(-1)!;
    } else {
      const progress = Math.min(1, Math.max(0, scrollTop / maxScroll));
      const firstH = items[0]!.offsetHeight;
      const lastH = items.at(-1)!.offsetHeight;
      const topFocal = Math.min(viewH * 0.42, firstH * 0.5 + 18);
      const bottomFocal = Math.max(viewH * 0.58, viewH - lastH * 0.5 - 14);
      focalY = topFocal + (bottomFocal - topFocal) * progress;
    }
    const span = Math.max(135, viewH * 0.76);

    for (let i = 0; i < items.length; i++) {
      const el = items[i]!;
      const dist = centers[i]! - focalY;
      if (dist <= 0) {
        const u = Math.min(1.4, -dist / span);
        const scale = motion ? 1 - u * 0.25 : 1 - u * 0.14;
        const tilt = motion ? -u * 13 : 0;
        const shiftY = motion ? u * 14 : 0;
        const opacity = Math.max(0.24, 1 - u * 0.56);
        el.style.transform = `translate3d(0, ${shiftY.toFixed(1)}px, 0) rotateX(${tilt.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
        el.style.opacity = opacity.toFixed(3);
      } else {
        const d = Math.min(1.2, dist / span);
        const scale = 1 - d * 0.08;
        const tilt = motion ? d * 5 : 0;
        const opacity = Math.max(0.42, 1 - d * 0.44);
        el.style.transform = `translate3d(0, 0, 0) rotateX(${tilt.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
        el.style.opacity = opacity.toFixed(3);
      }
    }
  }, [motion]);

  const scheduleDepth = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(applyDepth);
  }, [applyDepth]);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  // 牌堆更新时若处于自动跟随状态，自动滚到底部并刷新景深。
  const tailKey = `${entries.length}:${lastEntry?.passes.length ?? 0}:${showFreeCard ? 1 : 0}`;
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) {
      return;
    }
    if (followingRef.current) {
      const target = scroller.scrollHeight;
      lastScrollHeightRef.current = target;
      if (mountedRef.current && motion) {
        autoScrollUntilRef.current = performance.now() + 450;
        scroller.scrollTo({ top: target, behavior: "smooth" });
      } else {
        scroller.scrollTop = target;
      }
    }
    mountedRef.current = true;
    applyDepth();
    const timer = window.setTimeout(applyDepth, 260);
    return () => window.clearTimeout(timer);
  }, [tailKey, motion, applyDepth]);

  // 容器或内容尺寸变化（横竖屏旋转、收起/展开右侧栏）时重算景深并保持贴底。
  useEffect(() => {
    const scroller = scrollerRef.current;
    const track = trackRef.current;
    if (!scroller || !track) {
      return;
    }
    const observer = new ResizeObserver(() => {
      if (followingRef.current) {
        autoScrollUntilRef.current = performance.now() + 160;
        lastScrollHeightRef.current = scroller.scrollHeight;
        scroller.scrollTop = scroller.scrollHeight;
      }
      scheduleDepth();
    });
    observer.observe(scroller);
    observer.observe(track);
    return () => observer.disconnect();
  }, [scheduleDepth]);

  function onUserInteract() {
    autoScrollUntilRef.current = 0;
  }

  function handleScroll() {
    const scroller = scrollerRef.current;
    if (!scroller) {
      return;
    }
    if (followingRef.current && scroller.scrollHeight !== lastScrollHeightRef.current) {
      lastScrollHeightRef.current = scroller.scrollHeight;
      scroller.scrollTop = scroller.scrollHeight;
      scheduleDepth();
      return;
    }
    lastScrollHeightRef.current = scroller.scrollHeight;
    const distToBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    const atBottom = distToBottom <= 26;
    if (performance.now() >= autoScrollUntilRef.current || atBottom) {
      if (atBottom !== followingRef.current) {
        followingRef.current = atBottom;
        setFollowing(atBottom);
      }
    }
    scheduleDepth();
  }

  function jumpToLatest() {
    const scroller = scrollerRef.current;
    if (!scroller) {
      return;
    }
    followingRef.current = true;
    setFollowing(true);
    autoScrollUntilRef.current = performance.now() + 450;
    scroller.scrollTo({ top: scroller.scrollHeight, behavior: motion ? "smooth" : "auto" });
    scheduleDepth();
  }

  if (gathering) {
    return (
      <div className="poker-focal-stage">
        <div className="poker-felt-empty poker-felt-gather">
          <strong>全员过牌 · 清台</strong>
          <span>下一手自由出牌</span>
        </div>
      </div>
    );
  }

  if (!entries.length) {
    return (
      <div className="poker-focal-stage">
        <div className="poker-felt-empty">
          <strong>{table.rules.requireDiamondFour ? "首手须带 ♦4" : "自由出牌"}</strong>
          <span>{table.rules.clockwise ? "顺时针轮转" : "逆时针轮转"}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="poker-deck-wrap">
      <div
        className="poker-deck-scroll"
        ref={scrollerRef}
        onScroll={handleScroll}
        onWheel={onUserInteract}
        onPointerDown={onUserInteract}
        aria-label="出牌历史牌堆，可上下滑动查看"
      >
        <div className="poker-deck-track" ref={trackRef}>
          {entries.map((entry, idx) => {
            const special = ["炸弹", "同花顺", "王炸"].includes(entry.play.handType);
            const showRoundTag = idx > 0 && entry.round !== entries[idx - 1]!.round;
            const passText = entry.cleared
              ? "全员过 · 清台"
              : entry.passes.length
                ? entry.passes.map((s) => `${actorName(game, s)}过`).join(" · ")
                : "";
            return (
              <article
                key={entry.play.seq}
                className="poker-deck-item"
                data-lead={entry.isCurrentLead}
                data-cleared={entry.cleared}
                data-new-round={showRoundTag}
                data-special={special}
                data-enter={moving && move?.seq === entry.play.seq}
                aria-label={`${actorName(game, entry.play.seat)} ${entry.play.handType} ${formatPlay(entry.play)}`}
              >
                {showRoundTag && <span className="poker-deck-round">第 {entry.round} 轮</span>}
                <div className="poker-lead-meta">
                  <i
                    className={`poker-seat-dot poker-seat-dot-${entry.play.seat}`}
                    aria-hidden="true"
                  />
                  <span>{actorName(game, entry.play.seat)}</span>
                  <strong data-special={special}>{entry.play.handType}</strong>
                  {entry.play.remaining === 0 && <em className="poker-deck-win">胜</em>}
                </div>
                <PlayedHand play={entry.play} />
                {passText && <span className="poker-deck-note">{passText}</span>}
              </article>
            );
          })}

          {showFreeCard && (
            <article
              className="poker-deck-item poker-deck-open"
              data-lead="true"
              data-new-round="true"
            >
              <div className="poker-felt-empty poker-felt-empty--compact">
                <strong>自由出牌</strong>
                <span>第 {nextRound} 轮 · 上滑可回看上轮</span>
              </div>
            </article>
          )}
        </div>
      </div>

      {!following && (
        <button type="button" className="poker-deck-jump" onClick={jumpToLatest}>
          ↓ 回到当前牌
        </button>
      )}
    </div>
  );
}

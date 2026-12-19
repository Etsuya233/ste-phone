import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSystemMotionEnabled } from "../../../frontend/system/system-motion.tsx";
import type { PokerGame } from "../domain.ts";
import { handsAt, type Move } from "./rounds.ts";

function useForeground(active: boolean) {
  const [visible, setVisible] = useState(!document.hidden);
  useEffect(() => {
    const changed = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", changed);
    return () => document.removeEventListener("visibilitychange", changed);
  }, []);
  return active && visible;
}

/** 只排队播放已落桌的动作，绝不阻塞 Agent。离开、换视角、暂停时直接对齐实况。 */
export function useTablePlayback(game: PokerGame, viewer: number, active: boolean) {
  const { events, turnId, turn } = game.table;
  const foreground = useForeground(active);
  // 牌桌反馈独立于手机窗口转场，随设备的「减少动态效果」设置关闭。
  const motion = useSystemMotionEnabled(true);
  const animate = foreground && motion && game.mode === "running";
  const [cursor, display] = useState({ seq: turnId, moving: false, viewer });
  const { seq, moving } = cursor;
  const move = events[seq - 1] as Move | undefined;
  const gathering = moving && move?.type === "skip_turn" && move.cleared;

  useLayoutEffect(() => {
    if (!animate || cursor.viewer !== viewer) {
      if (moving || seq !== turnId || cursor.viewer !== viewer) {
        display({ seq: turnId, moving: false, viewer });
      }
      return;
    }
    if (!moving && seq !== turnId) {
      const next = events.slice(seq).find((e) => e.type !== "say")!;
      display({ seq: next.seq, moving: true, viewer });
    }
  }, [animate, cursor, events, moving, seq, turnId, viewer]);

  useEffect(() => {
    if (!moving) {
      return;
    }
    // 新聊天和后续出牌均不能重置当前动画的播放时间。
    const timer = window.setTimeout(
      () => display({ ...cursor, moving: false }),
      gathering ? 420 : 220,
    );
    return () => window.clearTimeout(timer);
  }, [cursor, gathering, moving]);

  return {
    move,
    hands: handsAt(game.table, seq),
    gathering,
    moving,
    foreground,
    caughtUp: seq === turnId,
    current: seq === turnId ? turn : (move?.next ?? events.find((e) => e.type !== "say")!.seat),
  };
}

export type Playback = ReturnType<typeof useTablePlayback>;

// 开关直接由用户手势触发，每张牌桌独占音频上下文。后台不播放，也不补播。
export function useTableSounds(human: number | null, { move, foreground }: Playback) {
  const [audio, setAudio] = useState<AudioContext>();
  const played = useRef(move);
  useEffect(
    () => () => {
      void audio?.close();
    },
    [audio],
  );

  useEffect(() => {
    if (played.current === move) {
      return;
    }
    played.current = move;
    if (!audio || !foreground || !move) {
      return;
    }
    if (move.type === "skip_turn") {
      note(audio, 240, 0, 0.09);
      if (move.cleared) {
        note(audio, 370, 0.08, 0.14);
      }
    } else {
      note(audio, 480, 0, 0.055);
      note(audio, 320, 0.025, 0.065);
    }
    if (human !== null && move.next === human) {
      note(audio, 660, 0.16, 0.17);
      note(audio, 880, 0.25, 0.2);
    }
  }, [audio, foreground, human, move]);

  function toggle() {
    if (audio) {
      setAudio(undefined);
    } else {
      const sound = new AudioContext();
      note(sound, 660, 0, 0.12);
      setAudio(sound);
    }
  }
  return { enabled: !!audio, toggle };
}

function note(audio: AudioContext, frequency: number, delay: number, duration: number) {
  const oscillator = audio.createOscillator();
  const volume = audio.createGain();
  const at = audio.currentTime + delay;
  oscillator.frequency.value = frequency;
  volume.gain.setValueAtTime(0, at);
  volume.gain.linearRampToValueAtTime(0.08, at + 0.005);
  volume.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  oscillator.connect(volume).connect(audio.destination);
  oscillator.start(at);
  oscillator.stop(at + duration);
}

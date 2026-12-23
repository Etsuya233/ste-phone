import { memo, useEffect, useRef, useState } from "react";
import { Button } from "../../../frontend/foundation/button.tsx";
import { AppPage } from "../../../frontend/foundation/app-page.tsx";
import { Text } from "../../../frontend/foundation/text.tsx";
function formatTime(ms: number) {
  const ticks = Math.floor(ms / 10);
  const minutes = Math.floor(ticks / 6000);
  const seconds = Math.floor(ticks / 100) % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(ticks % 100).padStart(2, "0")}`;
}

// 每帧只更新总时间和当前段。已结束的分段在下一次计次前保持不变。
const CompletedLaps = memo(function CompletedLaps({ laps }: { laps: number[] }) {
  // 按屏幕可见的百分秒比较，并列分段共享标记。
  const ticks = laps.map((duration) => Math.floor(duration / 10));
  let fastest = Infinity,
    slowest = 0;
  for (const tick of ticks) {
    fastest = Math.min(tick, fastest);
    slowest = Math.max(tick, slowest);
  }
  return ticks.map((tick, index) => {
    const rank =
      fastest === slowest
        ? undefined
        : tick === fastest
          ? "最快"
          : tick === slowest
            ? "最慢"
            : undefined;
    return (
      <li key={laps.length - index} data-rank={rank}>
        <span>第 {laps.length - index} 次</span>
        <span>{formatTime(tick * 10)}</span>
      </li>
    );
  });
});

// 刻度只随整秒变化，避免在每一帧重绘。
const MinuteScale = memo(function MinuteScale({ second }: { second: number }) {
  return (
    <svg className="stopwatch-scale" aria-hidden="true" viewBox="0 0 302 16">
      {Array.from({ length: 61 }, (_, i) => (
        <path
          key={i}
          d={`M${1 + i * 5} 16 V${i % 5 === 0 ? 2 : 10}`}
          className={i <= second ? "elapsed" : undefined}
        />
      ))}
    </svg>
  );
});

export function Stopwatch({
  onExit,
  active,
  setStart,
}: {
  onExit: () => void;
  active: boolean;
  setStart: (time: number | null) => void;
}) {
  const accumulated = useRef(0);
  const started = useRef(0);
  const startButton = useRef<HTMLButtonElement>(null);
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [laps, setLaps] = useState<number[]>([]);
  const [lapStart, setLapStart] = useState(0);
  useEffect(() => {
    if (!running || !active) {
      return;
    }
    let frame: number;
    const tick = () => {
      setElapsed(accumulated.current + performance.now() - started.current);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [running, active]);
  const toggle = () => {
    if (running) {
      accumulated.current += performance.now() - started.current;
      setElapsed(accumulated.current);
    } else {
      started.current = performance.now();
    }
    setStart(running ? null : started.current - accumulated.current);
    setRunning(!running);
  };
  function recordLap() {
    // 从同一个计时起点直接采样，避免使用上一帧的时间。暂停期间的时间不计入分段。
    const now = accumulated.current + performance.now() - started.current;
    setLaps([now - lapStart, ...laps]);
    setLapStart(now);
    setElapsed(now);
  }
  function reset() {
    accumulated.current = 0;
    setElapsed(0);
    setLaps([]);
    setLapStart(0);
    startButton.current!.focus({ preventScroll: true });
  }
  return (
    <AppPage title="秒表" back={{ label: "主屏幕", onClick: onExit }} className="stopwatch-page">
      <div className="stopwatch-face" role="timer" aria-label="总用时">
        <Text role="display">{formatTime(elapsed)}</Text>
        <MinuteScale second={Math.floor(elapsed / 1000) % 60} />
      </div>
      <div className="stopwatch-controls">
        <Button
          variant="reset"
          disabled={!running && elapsed === 0}
          onClick={running ? recordLap : reset}
        >
          {running ? "计次" : "重置"}
        </Button>
        <Button ref={startButton} variant={running ? "stop" : "start"} onClick={toggle}>
          {running ? "暂停" : elapsed > 0 ? "继续" : "开始"}
        </Button>
      </div>
      {(running || elapsed > 0) && (
        <ol className="stopwatch-laps" aria-label="分段用时" reversed>
          <li aria-current="true">
            <span>第 {laps.length + 1} 次</span>
            <span>{formatTime(elapsed - lapStart)}</span>
          </li>
          <CompletedLaps laps={laps} />
        </ol>
      )}
    </AppPage>
  );
}

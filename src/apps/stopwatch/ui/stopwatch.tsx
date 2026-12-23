import { memo, useEffect, useRef, useState } from "react";
import { Button } from "../../../frontend/foundation/button.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
import { Text } from "../../../frontend/foundation/text.tsx";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
function formatTime(ms: number) {
  const ticks = Math.floor(ms / 10);
  const minutes = Math.floor(ticks / 6000);
  const seconds = Math.floor(ticks / 100) % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(ticks % 100).padStart(2, "0")}`;
}

// 每帧只更新总时间和当前段。已结束的分段在下一次计次前保持不变。
const CompletedLaps = memo(function CompletedLaps({ laps }: { laps: number[] }) {
  return laps.map((duration, index) => (
    <li key={laps.length - index}>
      <span>第 {laps.length - index} 次</span>
      <span>{formatTime(duration)}</span>
    </li>
  ));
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
    <Page
      navBar={<NavBar title="秒表" back={{ label: "主屏幕", onClick: onExit }} />}
      className="stopwatch-page"
    >
      <div className="stopwatch-face" role="timer" aria-label="总用时">
        <Text role="display">{formatTime(elapsed)}</Text>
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
    </Page>
  );
}

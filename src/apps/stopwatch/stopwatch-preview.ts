import type { HomeContent } from "../../core/launcher/home-content.ts";

export function createStopwatchPreview() {
  let start: number | null = null;
  const content: HomeContent = (publish) => {
    if (start === null) {
      publish([]);
      return () => {};
    }
    const origin = start;
    function tick() {
      const seconds = Math.floor((performance.now() - origin) / 1000);
      const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
      publish([{ title: minutes + ":" + String(seconds % 60).padStart(2, "0"), text: "计时中" }]);
    }
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  };
  return {
    content,
    setStart: (time: number | null) => {
      start = time;
    },
  };
}

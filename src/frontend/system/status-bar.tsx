import { useContext } from "react";
import { SystemPresentation } from "./presentation.ts";
import { useLocalTime } from "./use-local-time.ts";

function StandardNetwork() {
  return (
    <>
      <span className="status-signal">
        <i />
        <i />
        <i />
        <i />
        <i />
      </span>
      <span className="status-carrier">STE</span>
      <svg className="status-wifi" viewBox="0 0 20 16">
        <path d="M2 5a13 13 0 0 1 16 0M5 8a8 8 0 0 1 10 0M8 11a3 3 0 0 1 4 0" />
        <circle cx="10" cy="14" r="1" />
      </svg>
    </>
  );
}
function MetroNetwork() {
  return (
    <>
      <svg className="metro-signal" viewBox="0 0 20 14">
        <path d="M0 11h3v3H0zM4 9h3v5H4zM8 6h3v8H8zM12 3h3v11h-3zM16 0h3v14h-3z" />
      </svg>
      <svg className="metro-wifi" viewBox="0 0 18 14">
        <path d="M0 4Q9-3 18 4L16.4 6Q9 .2 1.6 6ZM3 7.5Q9 3 15 7.5L13.3 9.6Q9 6.3 4.7 9.6ZM6.3 11Q9 9 11.7 11L9 14Z" />
      </svg>
    </>
  );
}

export function StatusBar({
  light,
  active,
  hideTime = false,
}: {
  light: boolean;
  active: boolean;
  hideTime?: boolean;
}) {
  const { indicators } = useContext(SystemPresentation);
  const now = useLocalTime(active && !hideTime);

  return (
    <div
      data-indicators={indicators}
      className={`status-bar ${light ? "status-bar--light" : ""}`}
      aria-label={
        hideTime
          ? "信号满格，电量充足"
          : `本地时间 ${now.getHours()}:${String(now.getMinutes()).padStart(2, "0")}，信号满格，电量充足`
      }
    >
      <div className="status-network" aria-hidden="true">
        {indicators === "metro" ? <MetroNetwork /> : <StandardNetwork />}
      </div>
      {!hideTime ? (
        <time>
          {String(now.getHours()).padStart(2, "0")}:{String(now.getMinutes()).padStart(2, "0")}
        </time>
      ) : null}
      <span className="status-battery" aria-hidden="true">
        <span />
      </span>
    </div>
  );
}

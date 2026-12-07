import type { ReadAloudController, ReadAloudSnapshot } from "../core/speech/read-aloud.ts";
import { Icon } from "./foundation/icon.tsx";

export const READ_ALOUD_PLAYER_HEIGHT = 48;

export function ReadAloudPlayer({
  controller,
  snapshot,
  title,
  tone,
}: {
  controller: ReadAloudController;
  snapshot: Exclude<ReadAloudSnapshot, { status: "idle" }>;
  title: string;
  tone: "wechat" | "diary";
}) {
  const { status } = snapshot;
  const { stateText, toggleLabel } = readAloudLabels(status);
  const detail = status === "error" ? snapshot.message : snapshot.segmentText;
  const progress = readAloudProgress(snapshot);
  function toggle() {
    if (status === "paused") {
      controller.resume();
    } else if (status === "error") {
      controller.retry();
    } else {
      controller.pause();
    }
  }
  return (
    <div
      className={`read-aloud-player read-aloud-player--${tone}`}
      data-status={status}
      style={{ height: READ_ALOUD_PLAYER_HEIGHT }}
      role="region"
      aria-label={`${title}，${stateText}，第 ${snapshot.segment} 段，共 ${snapshot.total} 段`}
    >
      <div className="read-aloud-player__progress" aria-hidden="true">
        {progress === null ? (
          <span className="read-aloud-player__indeterminate" />
        ) : (
          <span style={{ width: `${progress * 100}%` }} />
        )}
      </div>
      <button
        type="button"
        className="read-aloud-player__toggle"
        aria-label={toggleLabel}
        disabled={status === "loading"}
        onClick={toggle}
      >
        {status === "loading" ? (
          <span className="read-aloud-player__spinner" aria-hidden="true" />
        ) : (
          <ReadAloudToggleIcon status={status} />
        )}
      </button>
      <div className="read-aloud-player__text">
        <p className="read-aloud-player__title">
          <span>{title}</span>
          <span className="read-aloud-player__state" role="status">
            {stateText}
          </span>
        </p>
        <p className="read-aloud-player__detail" title={detail}>
          {detail}
        </p>
      </div>
      <button
        type="button"
        className="read-aloud-player__close"
        aria-label="结束朗读"
        onClick={() => controller.stop(snapshot.owner)}
      >
        <Icon>
          <svg viewBox="0 0 24 24">
            <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
          </svg>
        </Icon>
      </button>
    </div>
  );
}

function readAloudLabels(status: Exclude<ReadAloudSnapshot["status"], "idle">) {
  switch (status) {
    case "loading":
      return { stateText: "正在准备…", toggleLabel: "正在准备朗读" };
    case "paused":
      return { stateText: "已暂停", toggleLabel: "继续朗读" };
    case "error":
      return { stateText: "朗读失败", toggleLabel: "重试朗读" };
    case "playing":
      return { stateText: "正在朗读", toggleLabel: "暂停朗读" };
  }
}

function ReadAloudToggleIcon({
  status,
}: {
  status: Exclude<ReadAloudSnapshot["status"], "idle" | "loading">;
}) {
  return (
    <Icon className={`read-aloud-player__icon read-aloud-player__icon--${status}`}>
      {status === "paused" ? (
        <svg viewBox="0 0 24 24">
          <path d="M8 5.5v13l10-6.5z" fill="currentColor" stroke="none" />
        </svg>
      ) : status === "error" ? (
        <svg viewBox="0 0 24 24">
          <path d="M19 8a8 8 0 1 0 1 7" />
          <path d="M19 3v5h-5" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24">
          <rect x="7" y="5" width="3.5" height="14" rx="1" fill="currentColor" stroke="none" />
          <rect x="13.5" y="5" width="3.5" height="14" rx="1" fill="currentColor" stroke="none" />
        </svg>
      )}
    </Icon>
  );
}

function readAloudProgress(
  snapshot: Exclude<ReadAloudSnapshot, { status: "idle" }>,
): number | null {
  if (!snapshot.duration) {
    return snapshot.status === "loading" ? null : 0;
  }
  const within = Math.min(Math.max(snapshot.elapsed / snapshot.duration, 0), 1);
  return Math.min((snapshot.segment - 1 + within) / snapshot.total, 1);
}

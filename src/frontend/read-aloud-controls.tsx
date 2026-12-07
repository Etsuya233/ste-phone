import type { ReadAloudController, ReadAloudSnapshot } from "../core/speech/read-aloud.ts";
import { Button } from "./foundation/button.tsx";

export function ReadAloudControls({
  controller,
  snapshot,
  canPause = false,
  className,
}: {
  controller: ReadAloudController;
  snapshot: Exclude<ReadAloudSnapshot, { status: "idle" }>;
  canPause?: boolean;
  className: string;
}) {
  const { status, owner, segment, total } = snapshot;
  const progress = total > 1 ? `（${segment}/${total}）` : "";
  const label =
    status === "loading" ? "正在生成语音…" : status === "paused" ? "朗读已暂停" : "正在朗读";
  return (
    <div className={className}>
      {status === "error" ? (
        <p role="alert">朗读失败：{snapshot.message}</p>
      ) : (
        <p role="status">
          {label}
          {progress}
        </p>
      )}
      <div>
        {status === "error" ? <Button onClick={() => controller.retry()}>重试朗读</Button> : null}
        {canPause && status === "playing" ? (
          <Button onClick={() => controller.pause()}>暂停朗读</Button>
        ) : null}
        {canPause && status === "paused" ? (
          <Button onClick={() => controller.resume()}>继续朗读</Button>
        ) : null}
        <Button onClick={() => controller.stop(owner)}>停止朗读</Button>
      </div>
    </div>
  );
}

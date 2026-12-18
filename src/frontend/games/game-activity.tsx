import { useEffect, useState } from "react";
import { AgentRun, AgentToolCall } from "../agent/agent-activity.tsx";
import { Button, GroupedList, ListCell, Icon, NavBar, Page } from "../foundation/foundation.tsx";
import type { GameRun, GameStep } from "../../apps/game-sdk/public.ts";
const statuses = {
  running: "进行中",
  completed: "已完成",
  cancelled: "已取消",
  failed: "失败",
};

function Elapsed({ step, active }: { step: GameStep | GameRun; active: boolean }) {
  const [now, setNow] = useState(Date.now);
  const ticking = active && step.status === "running";
  useEffect(() => {
    if (!ticking) {
      return;
    }
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [ticking]);
  const ms = Math.max(0, (step.endedAt ?? now) - step.startedAt);
  return (
    <span className="games-elapsed">{ms < 1000 ? ms + " ms" : (ms / 1000).toFixed(1) + " s"}</span>
  );
}

function Steps({ run, active }: { run: GameRun; active: boolean }) {
  const requests = run.steps.filter((step) => step.kind === "request");
  const tools = run.steps.filter((step) => step.kind === "tool");
  // 仅在每次请求均报告用量后显示总数，避免把部分计数误作整轮费用。
  const tokens = requests.every((step) => step.tokens !== undefined)
    ? requests.reduce((sum, step) => sum + step.tokens!, 0)
    : undefined;
  return (
    <div className="games-steps">
      {requests.length > 0 && (
        <p className="games-step-counts">
          {requests.length} 次模型请求 · {tools.length} 次工具调用
          {tokens !== undefined && " · " + tokens.toLocaleString("zh-CN") + " tokens"}
        </p>
      )}
      {run.steps.map((step) => (
        <div key={step.id} className="games-step" data-status={step.status}>
          {step.kind === "tool" ? (
            <div className="games-tool">
              <AgentToolCall tool={step} />
              <span className="games-tool-name">{step.name}</span>
            </div>
          ) : (
            <div className="games-step-message">
              <strong>{step.label}</strong>
              {step.kind === "request" && (
                <span>
                  {step.connectionName} · {step.model}
                  {step.tokens !== undefined &&
                    " · " + step.tokens.toLocaleString("zh-CN") + " tokens"}
                </span>
              )}
              {step.kind === "action" && step.text && <p>{step.text}</p>}
            </div>
          )}
          <div className="games-step-meta">
            {step.kind !== "tool" && step.status !== "completed" && (
              <span>{statuses[step.status]}</span>
            )}
            {step.kind !== "action" && <Elapsed step={step} active={active} />}
          </div>
        </div>
      ))}
      {run.error && <p className="games-run-error">{run.error}</p>}
    </div>
  );
}

export function GameActivityButton({ onClick }: { onClick: () => void }) {
  return (
    <Button aria-label="Agent 记录" title="Agent 记录" onClick={onClick}>
      <Icon>
        <svg viewBox="0 0 24 24">
          <path d="M2 12h5l3-8 4 16 3-8h5" />
        </svg>
      </Icon>
    </Button>
  );
}

interface LimitProps {
  limit: number | null;
  onSave: (value: number | null) => void;
}
export function RequestLimit({ limit, onSave }: LimitProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(limit?.toString() ?? "");
  const [error, setError] = useState("");
  function save(value: number | null) {
    try {
      onSave(value);
      setEditing(false);
      setDraft(value?.toString() ?? "");
      setError("");
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  return (
    <>
      <ListCell
        title="每轮模型请求上限"
        value={limit === null ? "不限" : limit + " 次"}
        onClick={() => setEditing(!editing)}
      />
      {editing && (
        <div className="games-limit">
          <p>从下一轮生效。查询资料可能需要多次请求，空闲提醒单独算一轮。</p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              save(Number(draft));
            }}
          >
            <input
              aria-label="请求次数"
              type="number"
              min="1"
              step="1"
              required
              inputMode="numeric"
              value={draft}
              placeholder="次数"
              onChange={(event) => setDraft(event.target.value)}
            />
            <Button type="submit" disabled={!draft}>
              保存
            </Button>
            <Button onClick={() => save(null)}>不限</Button>
          </form>
          {error && <p role="alert">{error}</p>}
        </div>
      )}
    </>
  );
}

export function GameActivityHistory({
  runs,
  active,
  onBack,
  limit,
  onSave,
}: LimitProps & {
  runs: readonly GameRun[];
  active: boolean;
  onBack: () => void;
}) {
  const steps = runs.flatMap((run) => run.steps);
  const requests = steps.filter((step) => step.kind === "request").length;
  const tools = steps.filter((step) => step.kind === "tool").length;
  return (
    <Page
      className="game-debug"
      navBar={<NavBar title="Agent 记录" back={{ label: "返回", onClick: onBack }} />}
    >
      <div className="game-debug-content">
        <div className="game-settings">
          <GroupedList>
            <RequestLimit key={String(limit)} limit={limit} onSave={onSave} />
          </GroupedList>
        </div>
        <div className="game-debug-summary" role="status">
          <strong>
            {runs.length
              ? `本次共 ${requests} 次模型请求 · ${tools} 次工具调用`
              : "暂无 Agent 记录"}
          </strong>
          <span>仅保留本次运行记录，工具详情可能包含剧情秘密。</span>
        </div>
        {runs.toReversed().map((run, i) => (
          <article
            className="games-activity"
            data-status={run.status}
            key={run.id}
            aria-label={"第 " + (runs.length - i) + " 轮"}
          >
            <div className="games-activity-heading">
              <strong>
                第 {runs.length - i} 轮 · {run.trigger}
              </strong>
              <span>{statuses[run.status]}</span>
              <Elapsed step={run} active={active} />
            </div>
            <AgentRun
              expandedByDefault={i === 0}
              running={run.status === "running"}
              failed={run.status === "failed"}
              stepCount={run.steps.length}
              label={run.steps.at(-1)?.label}
            >
              <Steps run={run} active={active} />
            </AgentRun>
          </article>
        ))}
      </div>
    </Page>
  );
}

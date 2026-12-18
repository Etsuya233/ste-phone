import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AgentRun, AgentToolCall, AgentThinking } from "./agent-activity.tsx";
import { Button, Icon, NavBar, Page } from "../foundation/foundation.tsx";
import type { AgentActivity, AgentTrace, AgentStep } from "../../core/ai/agent-activity.ts";
const statuses = {
  running: "进行中",
  completed: "已完成",
  cancelled: "已取消",
  failed: "失败",
};

function Elapsed({ step, active }: { step: AgentStep | AgentTrace; active: boolean }) {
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
    <span className="trace-elapsed">{ms < 1000 ? ms + " ms" : (ms / 1000).toFixed(1) + " s"}</span>
  );
}

type RequestStep = Extract<AgentStep, { kind: "request" }>;
function Payload({ label, value }: { label: string; value: unknown }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="agent-payload" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{label}</summary>
      {open && <pre>{typeof value === "string" ? value : JSON.stringify(value, null, 2)}</pre>}
    </details>
  );
}
function RequestDetails({ step }: { step: RequestStep }) {
  const { usage, content, stopReason } = step;
  return (
    <>
      <span>
        {step.connectionName} · {step.model}
      </span>
      {usage && (
        <span>
          输入 {usage.input} · 输出 {usage.output}
          {usage.reasoning !== undefined && " · 其中推理 " + usage.reasoning}
          {!!usage.cacheRead && " · 缓存读取 " + usage.cacheRead}
          {!!usage.cacheWrite && " · 缓存写入 " + usage.cacheWrite}
          {" · 共 " + step.tokens?.toLocaleString("zh-CN") + " tokens"}
        </span>
      )}
      <Payload label="请求参数与消息" value={step.input} />
      {content.map((block, index) => {
        if (block.type === "thinking") {
          return (
            <AgentThinking
              key={index}
              text={block.thinking}
              running={step.status === "running" && index === content.length - 1}
            />
          );
        }
        if (block.type === "text") {
          return <Payload key={index} label="模型输出" value={block.text} />;
        }
        if (typeof block.arguments === "string") {
          return (
            <Payload key={index} label={"工具原始参数 · " + block.name} value={block.arguments} />
          );
        }
        return <Payload key={index} label={"工具请求 · " + block.name} value={block} />;
      })}
      {stopReason && step.error !== "finish_reason: " + stopReason && (
        <span>结束原因 · {stopReason}</span>
      )}
      {step.error && <p className="trace-run-error">{step.error}</p>}
    </>
  );
}

function Steps({ run, active }: { run: AgentTrace; active: boolean }) {
  const requests = run.steps.filter((step) => step.kind === "request");
  const tools = run.steps.filter((step) => step.kind === "tool");
  // 仅在每次请求均报告用量后显示总数，避免把部分计数误作整轮费用。
  const tokens = requests.every((step) => step.tokens !== undefined)
    ? requests.reduce((sum, step) => sum + step.tokens!, 0)
    : undefined;
  return (
    <div className="trace-steps">
      {requests.length > 0 && (
        <p className="trace-step-counts">
          {requests.length} 次模型请求 · {tools.length} 次工具调用
          {tokens !== undefined && " · " + tokens.toLocaleString("zh-CN") + " tokens"}
        </p>
      )}
      {run.steps.map((step) => (
        <div key={step.id} className="trace-step" data-status={step.status}>
          {step.kind === "tool" ? (
            <div className="trace-tool">
              <AgentToolCall tool={step} />
              <span className="trace-tool-name">{step.name}</span>
            </div>
          ) : (
            <div className="trace-step-message">
              <strong>{step.label}</strong>
              {step.kind === "request" ? (
                <RequestDetails step={step} />
              ) : (
                step.text && <p>{step.text}</p>
              )}
            </div>
          )}
          <div className="trace-step-meta">
            {step.kind !== "tool" && step.status !== "completed" && (
              <span>{statuses[step.status]}</span>
            )}
            {(step.kind === "request" || step.kind === "tool") && (
              <Elapsed step={step} active={active} />
            )}
          </div>
        </div>
      ))}
      {run.error && !requests.some((step) => step.error === run.error) && (
        <p className="trace-run-error">{run.error}</p>
      )}
    </div>
  );
}

export function AgentActivityButton({ onClick }: { onClick: () => void }) {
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

export function AgentHistoryPage({
  activity,
  active,
  onBack,
  children,
}: {
  children?: ReactNode;
  activity: Pick<AgentActivity, "getSnapshot" | "subscribe">;
  active: boolean;
  onBack: () => void;
}) {
  const runs = useSyncExternalStore(activity.subscribe, activity.getSnapshot);
  const steps = runs.flatMap((run) => run.steps);
  const requests = steps.filter((step) => step.kind === "request").length;
  const tools = steps.filter((step) => step.kind === "tool").length;
  return (
    <Page
      className="agent-history"
      navBar={<NavBar title="Agent 记录" back={{ label: "返回", onClick: onBack }} />}
    >
      <div className="agent-history-content">
        {children}
        <div className="agent-history-summary" role="status">
          <strong>
            {runs.length
              ? `本次共 ${requests} 次模型请求 · ${tools} 次工具调用`
              : "暂无 Agent 记录"}
          </strong>
        </div>
        {runs.toReversed().map((run, i) => (
          <article
            className="trace-activity"
            data-status={run.status}
            key={run.id}
            aria-label={"第 " + (runs.length - i) + " 轮"}
          >
            <div className="trace-activity-heading">
              <strong>
                第 {runs.length - i} 轮 · {run.trigger}
              </strong>
              <span>{statuses[run.status]}</span>
              <Elapsed step={run} active={active} />
            </div>
            <AgentRun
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

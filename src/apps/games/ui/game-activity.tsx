import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { AgentRun, AgentToolCall } from "../../../frontend/agent/agent-activity.tsx";
import { Button, NavBar, Page } from "../../../frontend/foundation/foundation.tsx";
import type { GameRun, GameStep } from "../agent-activity.ts";
import type { GamePageProps } from "./game-page.tsx";

const triggers: Record<GameRun["trigger"], string> = {
  start: "游戏开始",
  answer: "回答问题",
  chat: "玩家发言",
  verdict: "判定猜测",
  resume: "继续游戏",
  idle: "主动提醒",
};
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
                  {step.model}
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

type ActivityProps = Pick<GamePageProps, "state" | "navigation"> & { id: string };

export function GameActivity({ state, navigation, id }: ActivityProps) {
  const [open, setOpen] = useState(false);
  const statusId = useId();
  const panel = useRef<HTMLElement>(null);
  // 窄屏展开时让底部输入栏避开活动列表，后续步骤更新不抢走用户的滚动位置。
  useLayoutEffect(() => {
    if (open && navigation.current) {
      panel.current?.scrollIntoView({ block: "nearest" });
    }
  }, [open, navigation.current]);
  const runs = state.activity.filter((run) => run.gameId === id);
  const latest = runs.at(-1);
  if (!latest) {
    return null;
  }
  const label =
    latest.status === "running"
      ? (latest.steps.findLast((step) => step.status === "running")?.label ?? "进行中")
      : statuses[latest.status];
  return (
    <section ref={panel} className="games-activity" data-status={latest.status}>
      <button
        type="button"
        className="games-activity-toggle"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label="Agent 活动"
        aria-describedby={statusId}
      >
        <svg
          viewBox="0 0 20 20"
          width="17"
          height="17"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <path d="M1 10h4l3-7 4 14 3-7h4" />
        </svg>
        <strong>Agent 活动</strong>
        <span id={statusId} className="games-activity-label" role="status">
          第 {runs.length} 轮 · {label}
        </span>
        <Elapsed key={latest.id} step={latest} active={navigation.current} />
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path
            d="m5 3 5 5-5 5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {open && (
        <>
          <div className="games-activity-heading">
            <strong>{triggers[latest.trigger]}</strong>
            <Button onClick={() => navigation.push({ page: "activity", id })}>
              全部 {runs.length} 轮
            </Button>
          </div>
          <div
            className="games-activity-scroll"
            key={latest.id}
            role="region"
            aria-label="本轮活动"
            tabIndex={0}
          >
            <Steps run={latest} active={navigation.current} />
          </div>
        </>
      )}
    </section>
  );
}

export function GameActivityHistory({ state, navigation, id }: ActivityProps) {
  const runs = state.activity.filter((run) => run.gameId === id);
  return (
    <Page
      className="games"
      navBar={<NavBar title="Agent 活动" back={{ label: "返回", onClick: navigation.pop }} />}
    >
      <div className="games-lobby games-activity-history">
        {runs.toReversed().map((run, i) => (
          <article
            className="games-activity"
            data-status={run.status}
            key={run.id}
            aria-label={"第 " + (runs.length - i) + " 轮"}
          >
            <div className="games-activity-heading">
              <strong>
                第 {runs.length - i} 轮 · {triggers[run.trigger]}
              </strong>
              <span>{statuses[run.status]}</span>
              <Elapsed step={run} active={navigation.current} />
            </div>
            <AgentRun
              running={run.status === "running"}
              failed={run.status === "failed"}
              stepCount={run.steps.length}
              label={run.steps.at(-1)?.label}
            >
              <Steps run={run} active={navigation.current} />
            </AgentRun>
          </article>
        ))}
      </div>
    </Page>
  );
}

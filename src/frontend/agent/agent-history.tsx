import { useEffect, useReducer, useState, type ReactNode } from "react";
import { contentText, getSystemMessageText, type Message } from "@earendil-works/pi-ai";
import type { AgentActivity } from "../../core/ai/agent-activity.ts";
import { Button, Icon, NavBar, Page } from "../foundation/foundation.tsx";
import { AgentThinking } from "./agent-activity.tsx";

function Payload({ label, value }: { label: string; value: unknown }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="agent-payload" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{label}</summary>
      {open && <pre>{typeof value === "string" ? value : JSON.stringify(value, null, 2)}</pre>}
    </details>
  );
}

const roles = { system: "系统", user: "玩家输入", assistant: "模型回复", toolResult: "工具结果" };

function MessageBody({ message, streaming }: { message: Message; streaming: boolean }) {
  switch (message.role) {
    case "system":
      return (
        <>
          <Payload label="系统提示词" value={getSystemMessageText(message)} />
          {message.toolsAdded?.length && (
            <Payload label={`工具声明 · ${message.toolsAdded.length}`} value={message.toolsAdded} />
          )}
        </>
      );
    case "user":
      return <p>{contentText(message.content)}</p>;
    case "toolResult": {
      // 剧情查询可以正常执行并返回业务错误，Pi 只标记执行失败。
      const { details } = message;
      const failed =
        message.isError ||
        (typeof details === "object" &&
          details !== null &&
          "ok" in details &&
          details.ok === false);
      return (
        <Payload
          label={message.toolName + (failed ? " · 失败" : " · 完成")}
          value={contentText(message.content)}
        />
      );
    }
    case "assistant": {
      const { usage } = message;
      return (
        <>
          <span>
            {message.model} · {streaming ? "生成中" : message.stopReason}
          </span>
          {!!usage.totalTokens && (
            <span>
              输入 {usage.input} · 输出 {usage.output}
              {!!usage.reasoning && " · 其中推理 " + usage.reasoning}
              {!!usage.cacheRead && " · 缓存读取 " + usage.cacheRead}
              {!!usage.cacheWrite && " · 缓存写入 " + usage.cacheWrite}
              {" · 共 " + usage.totalTokens + " tokens"}
            </span>
          )}
          {message.content.map((part, i) => {
            switch (part.type) {
              case "thinking":
                return <AgentThinking key={i} running={streaming} text={part.thinking} />;
              case "text":
                return <p key={i}>{part.text}</p>;
              case "toolCall":
                return <Payload key={i} label={"工具调用 · " + part.name} value={part.arguments} />;
            }
          })}
        </>
      );
    }
  }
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
  activity: AgentActivity;
  active: boolean;
  onBack: () => void;
}) {
  const agent = activity.getSnapshot();
  const [, refresh] = useReducer((n) => n + 1, 0);
  // Pi 在原地更新消息。仅在记录页可见时订阅，不另存一份事件历史。
  useEffect(() => {
    if (!active) {
      return;
    }
    const unsubscribe = activity.subscribe(refresh);
    const unwatch = agent?.subscribe(() => refresh());
    refresh();
    return () => {
      unwatch?.();
      unsubscribe();
    };
  }, [activity, active, agent]);
  const state = agent?.state;
  const messages = state?.messages.slice() ?? [];
  const partial = state?.streamingMessage;
  if (partial) {
    messages.push(partial);
  }
  const queued = agent?.peekQueuedMessages() ?? [];
  return (
    <Page
      className="agent-history"
      navBar={<NavBar title="Agent 记录" back={{ label: "返回", onClick: onBack }} />}
    >
      <div className="agent-history-content">
        {children}
        <div className="agent-history-summary" role="status">
          <strong>
            {messages.length ? `当前对话 · ${messages.length} 条消息` : "暂无 Agent 记录"}
          </strong>
          {!!state?.pendingToolCalls.size && (
            <span>正在执行 {state.pendingToolCalls.size} 个工具</span>
          )}
          {state?.errorMessage && !state.isStreaming && (
            <p className="trace-run-error">{state.errorMessage}</p>
          )}
          {!!queued.length && <Payload label={`等待送达 · ${queued.length}`} value={queued} />}
        </div>
        {messages
          .map((message, i) => (
            <article className="trace-activity" key={i}>
              <div className="trace-activity-heading">
                <strong>{roles[message.role]}</strong>
                <span>#{i + 1}</span>
              </div>
              <div className="trace-step-message">
                <MessageBody message={message} streaming={message === partial} />
              </div>
            </article>
          ))
          .reverse()}
      </div>
    </Page>
  );
}

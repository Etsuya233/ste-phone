import { useEffect, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { getSystemMessageText, type SystemMessage } from "@earendil-works/pi-ai";
import type { AgentActivity } from "../../core/ai/agent-activity.ts";
import { Button, GroupedList, Icon, ListCell, NavBar, Page } from "../foundation/foundation.tsx";
import {
  AgentPayload,
  AgentRun,
  AgentStepText,
  AgentThinking,
  AgentToolCall,
} from "./agent-activity.tsx";
import { agentTranscript, type AssistantBlock } from "./agent-transcript.ts";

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

interface PageProps {
  activity: AgentActivity;
  active: boolean;
  onBack: () => void;
}

// Pi 原地更新消息。仅让当前可见页刷新，不另存步骤或消息副本。
function useAgent(activity: AgentActivity, active: boolean) {
  const agent = activity.getSnapshot();
  const [revision, refresh] = useReducer((n) => n + 1, 0);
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
  return { agent, revision };
}

export function AgentPage({
  activity,
  active,
  onBack,
  onHistory,
  children,
}: PageProps & { onHistory: () => void; children: ReactNode }) {
  const { agent } = useAgent(activity, active);
  const count = agent?.state.messages.length ?? 0;
  return (
    <Page
      className="agent-overview"
      navBar={<NavBar title="Agent" back={{ label: "返回", onClick: onBack }} />}
    >
      <div className="game-settings">
        <GroupedList>
          <ListCell
            title="当前对话"
            value={count ? count + " 条消息" : "暂无消息"}
            onClick={onHistory}
            disabled={!count}
          />
        </GroupedList>
        {children}
      </div>
    </Page>
  );
}

function Usage({ block }: { block: AssistantBlock }) {
  const { replies } = block;
  const total = replies.every((r) => r.usage.totalTokens > 0)
    ? replies.reduce((sum, r) => sum + r.usage.totalTokens, 0)
    : undefined;
  return (
    <details className="agent-usage">
      <summary>
        <span>{replies[0]!.model}</span>
        {total !== undefined && <span>{total.toLocaleString("zh-CN")} tokens</span>}
        <svg aria-hidden="true" viewBox="0 0 20 20">
          <circle cx="10" cy="10" r="8" />
          <path d="M10 9v5M10 6v.5" />
        </svg>
      </summary>
      {replies.map(({ usage, stopReason }, i) => (
        <div key={i}>
          <strong>
            #{i + 1} · {stopReason}
          </strong>
          {!!usage.totalTokens && (
            <p>
              输入 {usage.input} · 输出 {usage.output}
              {!!usage.reasoning && " · 其中推理 " + usage.reasoning}
              {!!usage.cacheRead && " · 缓存读取 " + usage.cacheRead}
              {!!usage.cacheWrite && " · 缓存写入 " + usage.cacheWrite}
              {" · 共 " + usage.totalTokens + " tokens"}
            </p>
          )}
        </div>
      ))}
    </details>
  );
}

function AssistantReply({ block, running }: { block: AssistantBlock; running: boolean }) {
  const { steps, text } = block;
  const count = steps.filter((step) => step.type !== "text").length;
  const failed =
    !text && steps.some((step) => step.type === "tool" && step.tool.status === "failed");
  return (
    <article className="agent-answer">
      {count > 0 && (
        <AgentRun running={running} failed={failed} stepCount={count} label="执行中">
          {steps.map((step, i) => {
            switch (step.type) {
              case "thinking":
                return (
                  <AgentThinking
                    key={i}
                    text={step.thinking}
                    running={running && i === steps.length - 1 && !text}
                  />
                );
              case "text":
                return <AgentStepText key={i} text={step.text} />;
              case "tool":
                return <AgentToolCall key={i} tool={step.tool} />;
            }
          })}
        </AgentRun>
      )}
      {text && <p>{text}</p>}
      {running ? (
        <span className="agent-waiting" role="status">
          正在生成…
        </span>
      ) : (
        <Usage block={block} />
      )}
    </article>
  );
}

function SystemInfo({ messages }: { messages: SystemMessage[] }) {
  return (
    <div className="agent-system-info">
      {messages.map((message, i) => (
        <details key={i}>
          <summary>系统提示词</summary>
          <AgentPayload label="系统提示词" value={getSystemMessageText(message)} />
        </details>
      ))}
      {messages.map((message, i) =>
        message.toolsAdded?.length ? (
          <details key={i}>
            <summary>工具声明 · {message.toolsAdded.length}</summary>
            <AgentPayload label="工具声明" value={message.toolsAdded} />
          </details>
        ) : null,
      )}
    </div>
  );
}

function useTranscriptScroll(active: boolean, revision: number) {
  const list = useRef<HTMLDivElement>(null);
  const [following, setFollowing] = useState(true);

  useLayoutEffect(() => {
    if (!active) {
      return;
    }
    const viewport = list.current!;
    const update = () =>
      setFollowing(viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 16);
    // 展开旧步骤可能使整页首次溢出，滚动位置没变时不会触发 scroll。
    const resize = new ResizeObserver(update);
    resize.observe(viewport);
    resize.observe(viewport.firstElementChild!);
    viewport.addEventListener("scroll", update);
    return () => {
      resize.disconnect();
      viewport.removeEventListener("scroll", update);
    };
  }, [active]);

  useLayoutEffect(() => {
    const viewport = list.current!;
    if (active && following) {
      viewport.scrollTop = viewport.scrollHeight;
    }
  }, [active, revision, following]);
  return { list, following, setFollowing };
}

export function AgentHistoryPage({
  activity,
  active,
  onBack,
  title = "当前对话",
  failure,
  queuedLabel = "等待送达",
}: PageProps & { title?: string; failure?: string; queuedLabel?: string }) {
  const { agent, revision } = useAgent(activity, active);
  const state = agent?.state;
  const messages = state?.messages.slice() ?? [];
  if (state?.streamingMessage) {
    messages.push(state.streamingMessage);
  }
  const blocks = agentTranscript(messages, state?.tools ?? []);
  const queued = agent?.peekQueuedMessages() ?? [];
  const { list, following, setFollowing } = useTranscriptScroll(active, revision);
  const [info, setInfo] = useState(false);

  const navBar = (
    <NavBar
      title={title}
      back={{ label: "Agent", onClick: onBack }}
      right={
        <Button aria-label="对话信息" aria-expanded={info} onClick={() => setInfo(!info)}>
          <Icon>
            <svg viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v5m0-9v.5" />
            </svg>
          </Icon>
        </Button>
      }
    />
  );
  return (
    <Page className="agent-history" layout="viewport" navBar={navBar}>
      {info && <SystemInfo messages={messages.filter((m) => m.role === "system")} />}
      <div className="agent-transcript" ref={list} role="log" aria-label="Agent 对话">
        <div className="agent-transcript-content">
          <div className="agent-start">{agent ? "对话开始" : "暂无消息"}</div>
          {blocks.map((block, i) =>
            block.role === "user" ? (
              <p key={i} className="agent-user">
                {activity.inputText(block)}
              </p>
            ) : (
              <AssistantReply
                key={i}
                block={block}
                running={!!state?.isStreaming && i === blocks.length - 1}
              />
            ),
          )}
          {state?.isStreaming && blocks.at(-1)?.role !== "assistant" && (
            <span className="agent-waiting">正在生成…</span>
          )}
          {(failure || state?.errorMessage) && !state?.isStreaming && (
            <p className="agent-error" role="alert">
              {failure || state?.errorMessage}
            </p>
          )}
          {queued.map(
            (m, i) =>
              m.role === "user" && (
                <p key={i} className="agent-user agent-queued">
                  {activity.inputText(m)}
                  <small>{queuedLabel}</small>
                </p>
              ),
          )}
        </div>
      </div>
      {!following && (
        <Button className="agent-latest" onClick={() => setFollowing(true)}>
          <Icon>
            <svg viewBox="0 0 24 24">
              <path d="M12 4v15m-6-6 6 6 6-6" />
            </svg>
          </Icon>
          最新消息
        </Button>
      )}
    </Page>
  );
}

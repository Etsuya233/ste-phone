import { backAction } from "../../../frontend/foundation/back-action.ts";
import { type RefObject, useId, useState, useSyncExternalStore } from "react";
import { Button, ComposerInput, Toolbar } from "../../../frontend/foundation/foundation.tsx";
import type { GamePageProps } from "./game-page.tsx";

export type ComposerMode = "chat" | "answer";

const modes: Record<ComposerMode, string> = { chat: "聊天", answer: "自由回答" };
const whispers = [
  { value: "interrupt", label: "立即打断", short: "打断", note: "搭档没说完，也先听你的" },
  { value: "steer", label: "等对方说完", short: "排队", note: "等搭档说完，再看你的话" },
] as const;

export function GameComposer({
  service,
  question,
  mode,
  onModeChange,
  busy,
  inputRef,
}: Pick<GamePageProps, "service"> & {
  question?: number;
  mode: ComposerMode;
  onModeChange: (mode: ComposerMode) => void;
  busy: boolean;
  inputRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const { preferences } = service;
  const chatMode = useSyncExternalStore(preferences.subscribe, preferences.mindReaderChatMode);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [drafts, setDrafts] = useState({ chat: "", answer: "" });
  const [target, setTarget] = useState(question);
  const panelId = useId();
  // 快捷回答或迟到的动作可能使输入框对应的问题失效。带着旧问题的草稿不能自动回答新问题。
  if (target !== question) {
    setTarget(question);
    setDrafts({ ...drafts, answer: "" });
  }
  const activeMode: ComposerMode = question !== undefined ? mode : "chat";
  const text = drafts[activeMode];
  const currentWhisper = whispers.find((item) => item.value === chatMode) ?? whispers[0];
  const placeholder =
    activeMode === "answer"
      ? `自由回答第 ${question} 问…`
      : busy && chatMode === "steer"
        ? "等对方说完再看的消息…"
        : "聊天，或给点线索…";

  function chooseWhisper(choice: (typeof whispers)[number]["value"]) {
    try {
      if (choice !== chatMode) {
        preferences.setMindReaderChatMode(choice);
      }
      setError("");
      onModeChange("chat");
      setOpen(false);
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  return (
    <Toolbar
      variant="composer"
      className="games-composer"
      data-mode={activeMode}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
        }
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim()) {
          return;
        }
        service.send({ type: activeMode, text: text.trim() });
        setDrafts({ ...drafts, [activeMode]: "" });
        onModeChange("chat");
        setOpen(false);
      }}
    >
      {error && (
        <div role="alert" className="games-notice">
          {error}
        </div>
      )}
      {open && (
        <div
          id={panelId}
          ref={backAction({ onClick: () => setOpen(false) }, "menu")}
          className="games-whisper-menu"
          role="group"
          aria-label="聊天插话方式"
        >
          {whispers.map(({ value, label, note }) => (
            <button
              key={value}
              type="button"
              aria-pressed={chatMode === value}
              onClick={() => chooseWhisper(value)}
            >
              <strong>{label}</strong>
              <small>{note}</small>
            </button>
          ))}
        </div>
      )}
      {activeMode === "answer" && question !== undefined && (
        <div className="games-answer-banner">
          <span>
            <b>✎</b> 正在回答第 {question} 问
          </span>
          <button
            type="button"
            className="games-answer-cancel"
            onClick={() => onModeChange("chat")}
          >
            切回聊天 ×
          </button>
        </div>
      )}
      <div className="games-send">
        {activeMode === "chat" && (
          <button
            type="button"
            className="games-whisper-trigger"
            data-whisper={chatMode}
            data-busy={busy}
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={`聊天插话方式：${currentWhisper.label}`}
            onClick={() => setOpen((shown) => !shown)}
          >
            <WhisperIcon mode={chatMode} />
            <span>{currentWhisper.short}</span>
          </button>
        )}
        <ComposerInput
          submitOnEnter
          ref={inputRef}
          value={text}
          aria-label={modes[activeMode]}
          placeholder={placeholder}
          onChange={(e) => setDrafts({ ...drafts, [activeMode]: e.target.value })}
        />
        <Button type="submit" disabled={!text.trim()}>
          {activeMode === "answer" ? "回答" : "发送"}
        </Button>
      </div>
    </Toolbar>
  );
}

function WhisperIcon({ mode }: { mode: "interrupt" | "steer" }) {
  if (mode === "steer") {
    return (
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M3 4.5h10M3 8h7M3 11.5h5" />
        <circle cx="12" cy="10.5" r="2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M9.2 1.8 3.8 8.6h4L6.8 14.2l5.4-6.8h-4Z" />
    </svg>
  );
}

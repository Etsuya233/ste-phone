import { useId, useState, useSyncExternalStore } from "react";
import { Button, Toolbar } from "../../../frontend/foundation/foundation.tsx";
import type { GamePageProps } from "./game-page.tsx";

const modes = { chat: "聊天", answer: "自由回答" };
const placeholders = { chat: "聊天，或给点线索…", answer: "回答当前问题…" };
const whispers = [
  { value: "interrupt", label: "立即打断", note: "搭档没说完，也先听你的" },
  { value: "steer", label: "等对方说完", note: "等搭档说完，再看你的话" },
] as const;

export function GameComposer({
  service,
  question,
}: Pick<GamePageProps, "service"> & { question?: number }) {
  const { preferences } = service;
  const chatMode = useSyncExternalStore(preferences.subscribe, preferences.mindReaderChatMode);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<keyof typeof modes>("chat");
  const [drafts, setDrafts] = useState({ chat: "", answer: "" });
  const [target, setTarget] = useState(question);
  const panelId = useId();
  // 快捷回答或迟到的动作可能使输入框对应的问题失效。带着旧问题的草稿不能自动回答新问题。
  if (target !== question) {
    setTarget(question);
    if (mode === "answer") {
      setMode("chat");
    }
    setDrafts({ ...drafts, answer: "" });
  }
  const text = drafts[mode];
  function chooseWhisper(choice: (typeof whispers)[number]["value"]) {
    try {
      if (choice !== chatMode) {
        preferences.setMindReaderChatMode(choice);
      }
      setError("");
      setMode("chat");
      setOpen(false);
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  return (
    <Toolbar
      variant="composer"
      className="games-composer"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          setOpen(false);
        }
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim()) {
          return;
        }
        service.send({ type: mode, text: text.trim() });
        setDrafts({ ...drafts, [mode]: "" });
        setMode("chat");
        setOpen(false);
      }}
    >
      {error && (
        <div role="alert" className="games-notice">
          {error}
        </div>
      )}
      {open && (
        <div id={panelId} className="games-whisper-menu" role="group" aria-label="聊天插话方式">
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
      <div className="games-modes">
        <button
          type="button"
          className="games-mode-trigger"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={`聊天插话方式：${chatMode === "steer" ? "等对方说完" : "立即打断"}`}
          onClick={() => setOpen(!open)}
        >
          <span className="games-mode-spark" aria-hidden="true">
            ✦
          </span>
          {chatMode === "steer" ? "等对方说完" : "立即打断"}
          <span className="games-mode-caret" aria-hidden="true">
            ⌄
          </span>
        </button>
        {question !== undefined && (
          <button
            type="button"
            className="games-free-answer"
            aria-pressed={mode === "answer"}
            onClick={() => {
              setOpen(false);
              setMode(mode === "answer" ? "chat" : "answer");
            }}
          >
            {modes.answer}
          </button>
        )}
      </div>
      <div className="games-send">
        <input
          value={text}
          aria-label={modes[mode]}
          placeholder={placeholders[mode]}
          onChange={(e) => setDrafts({ ...drafts, [mode]: e.target.value })}
        />
        <Button type="submit" disabled={!text.trim()}>
          发送
        </Button>
      </div>
    </Toolbar>
  );
}

import { useState, useSyncExternalStore } from "react";
import { Button, Toolbar } from "../../../frontend/foundation/foundation.tsx";
import type { GamePageProps } from "./game-page.tsx";

const modes = { chat: "聊天", answer: "自由回答" };
const placeholders = { chat: "聊天，或给点线索…", answer: "回答当前问题…" };

export function GameComposer({
  service,
  question,
}: Pick<GamePageProps, "service"> & { question?: number }) {
  const { preferences } = service;
  const chatMode = useSyncExternalStore(preferences.subscribe, preferences.mindReaderChatMode);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<keyof typeof modes>("chat");
  const [drafts, setDrafts] = useState({ chat: "", answer: "" });
  const [target, setTarget] = useState(question);
  // 快捷回答或迟到的动作可能使输入框对应的问题失效。带着旧问题的草稿不能自动回答新问题。
  if (target !== question) {
    setTarget(question);
    if (mode === "answer") {
      setMode("chat");
    }
    setDrafts({ ...drafts, answer: "" });
  }
  const text = drafts[mode];
  return (
    <Toolbar
      variant="composer"
      className="games-composer"
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim()) {
          return;
        }
        service.send({ type: mode, text: text.trim() });
        setDrafts({ ...drafts, [mode]: "" });
        setMode("chat");
      }}
    >
      {error && (
        <div role="alert" className="games-notice">
          {error}
        </div>
      )}
      <div role="group" aria-label="输入方式" className="games-modes">
        {(["interrupt", "steer"] as const).map((choice) => (
          <button
            key={choice}
            type="button"
            aria-pressed={mode === "chat" && chatMode === choice}
            onClick={() => {
              try {
                if (choice !== chatMode) {
                  preferences.setMindReaderChatMode(choice);
                }
                setError("");
                setMode("chat");
              } catch (cause) {
                setError((cause as Error).message);
              }
            }}
          >
            {choice === "steer" ? "等对方说完" : "立即打断"}
          </button>
        ))}
        {question !== undefined && (
          <button type="button" aria-pressed={mode === "answer"} onClick={() => setMode("answer")}>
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

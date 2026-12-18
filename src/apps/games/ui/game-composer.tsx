import { useState } from "react";
import { Button, Toolbar } from "../../../frontend/foundation/foundation.tsx";
import type { GamePageProps } from "./game-page.tsx";

const modes = { chat: "聊天", answer: "自由回答" };
const placeholders = { chat: "聊天，或给点线索…", answer: "回答当前问题…" };

export function GameComposer({
  service,
  question,
  disabled,
}: Pick<GamePageProps, "service"> & { question?: number; disabled: boolean }) {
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
        if (!text.trim() || disabled) {
          return;
        }
        service.send({ type: mode, text: text.trim() });
        setDrafts({ ...drafts, [mode]: "" });
        setMode("chat");
      }}
    >
      {question !== undefined && (
        <div role="group" aria-label="输入方式" className="games-modes">
          {(["chat", "answer"] as const).map((m) => (
            <button type="button" key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>
              {modes[m]}
            </button>
          ))}
        </div>
      )}
      <div className="games-send">
        <input
          maxLength={500}
          value={text}
          aria-label={modes[mode]}
          placeholder={placeholders[mode]}
          onChange={(e) => setDrafts({ ...drafts, [mode]: e.target.value })}
        />
        <Button type="submit" disabled={!text.trim() || disabled}>
          发送
        </Button>
      </div>
    </Toolbar>
  );
}

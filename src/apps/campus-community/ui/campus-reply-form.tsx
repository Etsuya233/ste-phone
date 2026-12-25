import { Button, ComposerInput, Toolbar } from "../../../frontend/foundation/foundation.tsx";
import type { ReactNode, RefObject } from "react";

export function CampusReplyForm({
  generate,
  input,
  replyName,
  busy,
  text,
  onText,
  invalid,
  onCancel,
  onSend,
}: {
  generate: ReactNode;
  input: RefObject<HTMLTextAreaElement | null>;
  replyName: string | null;
  busy: boolean;
  text: string;
  onText(text: string): void;
  invalid: boolean;
  onCancel: () => void;
  onSend: (text: string) => Promise<boolean>;
}) {
  return (
    <Toolbar
      variant="composer"
      className="campus-reply"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!busy && !invalid && text.trim()) {
          await onSend(text.trim());
        }
      }}
    >
      {replyName || invalid ? (
        <div className="campus-reply-target">
          {invalid ? (
            <span role="alert">原评论已删除，请取消或重新选择回复</span>
          ) : (
            <span>回复 {replyName}</span>
          )}
          <Button aria-label="取消回复" disabled={busy} onClick={onCancel}>
            ×
          </Button>
        </div>
      ) : null}
      <div className="campus-row">
        {generate}
        <ComposerInput
          submitOnEnter
          ref={input}
          aria-label="评论正文"
          placeholder="写一条评论…"
          value={text}
          disabled={busy}
          onChange={(event) => onText(event.target.value)}
        />
        <Button type="submit" disabled={busy || invalid || !text.trim()}>
          发送
        </Button>
      </div>
    </Toolbar>
  );
}

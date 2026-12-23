import { ComposerInput } from "../../../frontend/foundation/composer-input.tsx";
import type { RefObject } from "react";
import { Toolbar } from "../../../frontend/foundation/toolbar.tsx";
import { Button } from "../../../frontend/foundation/button.tsx";
import type { MomentComment } from "../wechat-moments.ts";
import type { WechatSnapshot } from "../wechat.ts";

/** 固定底栏承载评论草稿和回复目标，页面正文只负责阅读和评论列表。 */
export function MomentCommentBar({
  textarea,
  text,
  replyTo,
  people,
  error,
  status,
  disabled,
  onTextChange,
  onCancelReply,
  onSubmit,
}: {
  textarea: RefObject<HTMLTextAreaElement | null>;
  text: string;
  replyTo: MomentComment | null;
  people: WechatSnapshot["people"];
  error: string | null;
  status: "editing" | "saving" | "deleting" | "deleted";
  disabled: boolean;
  onTextChange(text: string): void;
  onCancelReply(): void;
  onSubmit(): void;
}) {
  const replyName = replyTo
    ? (people.find((person) => person.id === replyTo.author.id)?.name ?? replyTo.author.name)
    : null;
  return (
    <Toolbar variant="grouped" className="wechat-moment-comment-bar">
      <div className="wechat-moment-comment-surface" data-toolbar-group>
        {replyTo ? (
          <div className="wechat-moment-reply-target">
            <span>回复 {replyName}</span>
            <Button disabled={status !== "editing"} onClick={onCancelReply}>
              取消
            </Button>
          </div>
        ) : null}
        {error ? (
          <p className="wechat-moment-comment-error" role="alert">
            {error}
          </p>
        ) : null}
        <form
          className="wechat-moment-comment-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!disabled) {
              onSubmit();
            }
          }}
        >
          <ComposerInput
            ref={textarea}
            aria-label={replyName ? `回复 ${replyName}` : "评论"}
            placeholder={replyName ? "写下回复…" : "说点什么…"}
            value={text}
            disabled={status !== "editing"}
            onChange={(event) => onTextChange(event.target.value)}
          />
          <Button
            type="submit"
            variant="filled"
            className="wechat-moment-primary"
            disabled={disabled || !text.trim()}
          >
            {status === "saving" ? "发送中" : "发送"}
          </Button>
        </form>
      </div>
    </Toolbar>
  );
}

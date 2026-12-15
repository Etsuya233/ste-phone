import type { RefObject } from "react";
import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "../../../frontend/foundation/button.tsx";
import { WechatChatAttachments } from "./wechat-chat-attachments.tsx";
import { WechatAddIcon, WechatSmileIcon } from "./wechat-chat-icons.tsx";
import { WechatStickerPanel } from "./wechat-sticker-panel.tsx";
import type { WechatStickerLibrary } from "../wechat-sticker-library.ts";
import type { WechatStickerPack } from "../wechat-stickers.ts";

type ComposerPanel = "none" | "stickers" | "attachments";

interface ComposerProps {
  value: string;
  emptyAction: string | null;
  pendingCount: number;
  busyNotice: string | null;
  disabled: boolean;
  replying: boolean;
  onStop(): void;
  delayed: boolean;
  onQueue(): void;
  onChange(value: string): void;
  onSend(): void;
  onHeightChange(height: number): void;
  packs: readonly WechatStickerPack[];
  stickers: WechatStickerLibrary;
  onSendSticker(marker: string): void;
  onManageStickers(): void;
  onPickImage(): void;
  payments?: { onRedPacket(): void; onTransfer(): void };
}

// 草稿、状态提示和面板共用一次测量，避免安全区重复计入底栏高度。
export function WechatComposer(props: ComposerProps) {
  const { value, emptyAction, pendingCount, busyNotice, disabled, replying, delayed, payments } =
    props;
  const form = useRef<HTMLDivElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [panel, setPanel] = useState<ComposerPanel>("none");
  const hasText = !!value.trim();
  const canSubmit = !disabled && (hasText || emptyAction !== null);
  useComposerHeight(textarea, form, value, props.onHeightChange);
  const toggle = (next: Exclude<ComposerPanel, "none">) => {
    textarea.current?.blur();
    setPanel((current) => (current === next ? "none" : next));
  };
  const pick = (open: () => void) => {
    setPanel("none");
    open();
  };
  return (
    <div ref={form} className="wechat-compose-area">
      {(pendingCount > 0 || busyNotice) && (
        <div className="wechat-compose-status wechat-floating-glass" role="status">
          {pendingCount > 0 && <span>{pendingCount} 条待回复</span>}
          {busyNotice && <span>{busyNotice}，暂不能发送</span>}
        </div>
      )}
      <form
        className={`wechat-composer ${delayed ? "wechat-composer--delayed" : ""}`}
        onSubmit={(event) => {
          event.preventDefault();
          if (canSubmit) {
            props.onSend();
          }
        }}
      >
        <Button
          className="wechat-composer-icon wechat-attachments-toggle wechat-floating-glass"
          aria-label="添加附件"
          aria-expanded={panel === "attachments"}
          disabled={disabled}
          onClick={() => toggle("attachments")}
        >
          <WechatAddIcon />
        </Button>
        <div className="wechat-composer-field wechat-floating-glass">
          <textarea
            ref={textarea}
            aria-label="消息"
            rows={1}
            value={value}
            placeholder="发消息"
            onChange={(event) => props.onChange(event.target.value)}
            onFocus={() => setPanel("none")}
          />
          <Button
            className="wechat-composer-icon wechat-sticker-toggle"
            aria-label="表情"
            aria-expanded={panel === "stickers"}
            onClick={() => toggle("stickers")}
          >
            <WechatSmileIcon />
          </Button>
        </div>
        <div className="wechat-composer-actions wechat-floating-glass">
          {/* 停止与发送使用独立节点，避免停止后切回 submit 导致同一次点击提交草稿。 */}
          {replying ? (
            <Button key="stop" variant="danger" className="wechat-stop" onClick={props.onStop}>
              停止
            </Button>
          ) : (
            <Button
              key="send"
              type="submit"
              variant={delayed ? "plain" : "filled"}
              className="wechat-send"
              disabled={!canSubmit}
            >
              {hasText ? "发送" : (emptyAction ?? "发送")}
            </Button>
          )}
          {delayed && hasText && !replying && (
            <Button
              variant="filled"
              className="wechat-queue-message"
              aria-label="加入消息队列"
              disabled={disabled}
              onClick={props.onQueue}
            >
              入队
            </Button>
          )}
        </div>
      </form>
      {panel !== "none" && (
        <div className="wechat-composer-panel wechat-floating-glass">
          {panel === "stickers" ? (
            <WechatStickerPanel
              packs={props.packs}
              stickers={props.stickers}
              disabled={disabled}
              onSend={props.onSendSticker}
              onManage={props.onManageStickers}
            />
          ) : (
            <WechatChatAttachments
              disabled={disabled}
              onImage={() => pick(props.onPickImage)}
              payments={
                payments && {
                  onRedPacket: () => pick(payments.onRedPacket),
                  onTransfer: () => pick(payments.onTransfer),
                }
              }
            />
          )}
        </div>
      )}
    </div>
  );
}

/** 统一维护输入框增高、底栏测量和隐藏页面的尺寸约定。 */
function useComposerHeight(
  textarea: RefObject<HTMLTextAreaElement | null>,
  form: RefObject<HTMLDivElement | null>,
  value: string,
  onHeightChange: (height: number) => void,
) {
  useLayoutEffect(() => {
    if (!CSS.supports("field-sizing", "content")) {
      resizeDraft(textarea.current!);
    }
  }, [value, textarea]);
  useLayoutEffect(() => {
    if (CSS.supports("field-sizing", "content")) {
      return;
    }
    const element = textarea.current!;
    let width: number | undefined;
    const observer = new ResizeObserver(([entry]) => {
      // 跨过窄屏断点时，同一份草稿也会重新换行；忽略自身增高引起的回调。
      const newWidth = entry!.borderBoxSize[0]!.inlineSize;
      if (newWidth !== width) {
        width = newWidth;
        if (width > 0) {
          resizeDraft(element);
        }
      }
    });
    observer.observe(element, { box: "border-box" });
    return () => observer.disconnect();
  }, [textarea]);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      // 页面隐藏在导航栈中时尺寸为零，保留上一次的前台高度。
      const height = Math.round(entry!.contentRect.height);
      if (height > 0) {
        onHeightChange(height);
      }
    });
    observer.observe(form.current!);
    return () => observer.disconnect();
  }, [onHeightChange, form]);
}

// 高度上下限由 CSS 控制，scrollHeight 不包含边框。
function resizeDraft(element: HTMLTextAreaElement) {
  element.style.height = "auto";
  const border = element.offsetHeight - element.clientHeight;
  element.style.height = `${element.scrollHeight + border}px`;
  element.style.overflowY = element.scrollHeight > element.clientHeight ? "auto" : "hidden";
}

import { backAction } from "../../../frontend/foundation/back-action.ts";
import { ComposerInput } from "../../../frontend/foundation/composer-input.tsx";
import { useRef, useState } from "react";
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
  packs: readonly WechatStickerPack[];
  stickers: WechatStickerLibrary;
  onSendSticker(marker: string): void;
  onManageStickers(): void;
  onPickImage(): void;
  payments?: { onRedPacket(): void; onTransfer(): void };
}

export function WechatComposer(props: ComposerProps) {
  const { value, emptyAction, pendingCount, busyNotice, disabled, replying, delayed, payments } =
    props;
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [panel, setPanel] = useState<ComposerPanel>("none");
  const hasText = !!value.trim();
  const canSubmit = !disabled && (hasText || emptyAction !== null);
  const toggle = (next: Exclude<ComposerPanel, "none">) => {
    textarea.current?.blur();
    setPanel((current) => (current === next ? "none" : next));
  };
  const pick = (open: () => void) => {
    setPanel("none");
    open();
  };
  return (
    <div className="wechat-compose-area">
      {(pendingCount > 0 || busyNotice) && (
        <div className="wechat-compose-status" data-toolbar-group role="status">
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
          className="wechat-composer-icon wechat-attachments-toggle"
          data-toolbar-group
          aria-label="添加附件"
          aria-expanded={panel === "attachments"}
          disabled={disabled}
          onClick={() => toggle("attachments")}
        >
          <WechatAddIcon />
        </Button>
        <div className="wechat-composer-field" data-toolbar-group>
          <ComposerInput
            ref={textarea}
            aria-label="消息"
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
        <div className="wechat-composer-actions" data-toolbar-group>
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
        <div
          ref={backAction({ onClick: () => setPanel("none") }, "menu")}
          className="wechat-composer-panel"
          data-toolbar-group
        >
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

import { useSyncExternalStore } from "react";
import { WechatComposer } from "./wechat-composer.tsx";
import type { WechatPageProps } from "./wechat-page.tsx";
import { wechatChatWriteBusy } from "./wechat-chat-writing.ts";
import type { WechatGroupConversation } from "../wechat.ts";

export function WechatChatComposer({
  wechat,
  state,
  navigation,
  id,
  stickers,
  stickerState,
  sendMode,
  available,
  currentId,
  group,
  pendingCount,
  onHeightChange,
}: WechatPageProps & {
  id: string;
  available: boolean;
  currentId: string | null;
  group?: WechatGroupConversation;
  pendingCount: number;
  onHeightChange(height: number): void;
}) {
  const draft = useSyncExternalStore(wechat.subscribeDraft, () => wechat.getDraft(id));
  const reply = state.reply;
  const replying = reply.status === "running" && reply.conversationId === currentId;
  const otherBusy =
    reply.status !== "idle" && reply.status !== "error" && reply.conversationId !== currentId;
  const alone = group?.memberIds.length === 1;
  const opening = group ? "让群友开口" : "让对方开口";
  return (
    <WechatComposer
      value={draft}
      emptyAction={alone ? null : pendingCount ? "生成回复" : opening}
      pendingCount={alone ? 0 : pendingCount}
      busyNotice={
        otherBusy
          ? reply.status === "running"
            ? "另一会话正在生成回复"
            : "另一会话正在保存消息"
          : null
      }
      disabled={!available || wechatChatWriteBusy(state)}
      replying={replying}
      onStop={() => wechat.cancel()}
      delayed={!alone && sendMode === "delayed"}
      onQueue={() => void wechat.enqueue(id, draft)}
      onChange={(text) => wechat.setDraft(id, text)}
      onSend={() => void wechat.send(id, draft)}
      onHeightChange={onHeightChange}
      packs={stickerState.packs}
      stickers={stickers}
      onSendSticker={(marker) =>
        void wechat[sendMode === "delayed" ? "enqueue" : "send"](id, marker, {
          preserveDraft: true,
        })
      }
      onManageStickers={() => navigation.push({ page: "stickers" })}
      onPickImage={() => navigation.push({ page: "chat-image", id })}
      payments={
        group
          ? undefined
          : {
              onRedPacket: () =>
                navigation.push({ page: "chat-payment-compose", id, kind: "redPacket" }),
              onTransfer: () =>
                navigation.push({ page: "chat-payment-compose", id, kind: "transfer" }),
            }
      }
    />
  );
}

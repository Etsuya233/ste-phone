import { useSyncExternalStore } from "react";
import { WechatComposer } from "./wechat-composer.tsx";
import type { WechatPageProps } from "./wechat-page.tsx";
import { wechatChatWriteBusy } from "./wechat-chat-writing.ts";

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
  onHeightChange,
}: WechatPageProps & {
  id: string;
  available: boolean;
  currentId: string | null;
  group: boolean;
  onHeightChange(height: number): void;
}) {
  const draft = useSyncExternalStore(wechat.subscribeDraft, () => wechat.getDraft(id));
  const replying = state.reply.status === "running" && state.reply.conversationId === currentId;
  return (
    <WechatComposer
      value={draft}
      disabled={!available || wechatChatWriteBusy(state)}
      replying={replying}
      onStop={() => wechat.cancel()}
      delayed={sendMode === "delayed"}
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

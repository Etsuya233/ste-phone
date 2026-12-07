import { useLayoutEffect } from "react";
import type { ReadAloudController } from "../../../core/speech/read-aloud.ts";
import { usePageReadAloud } from "../../../frontend/use-page-read-aloud.ts";
import type { WechatConversation, WechatMessage } from "../wechat.ts";
import { findWechatSticker, type WechatStickerPack } from "../wechat-stickers.ts";

export function useWechatReadAloud({
  controller,
  active,
  id,
  conversation,
  packs,
}: {
  controller: ReadAloudController;
  active: boolean;
  id: string;
  conversation: WechatConversation | undefined;
  packs: readonly WechatStickerPack[];
}) {
  const speech = usePageReadAloud(controller, active, id);
  const currentMessage = speech.itemId
    ? conversation?.messages.find((message) => message.id === speech.itemId)
    : undefined;
  const currentOwner = speech.snapshot?.owner;
  const currentText = readMessageText(currentMessage, packs);
  useLayoutEffect(() => {
    // 撤回或删除保存成功后，停止对应正文，即使虚拟列表已移除了气泡。
    if (currentOwner && !currentText) {
      controller.stop(currentOwner);
    }
  }, [controller, currentOwner, currentText]);

  function actionFor(message: WechatMessage | undefined) {
    const text = readMessageText(message, packs);
    if (!message || !text || message.id === speech.itemId) {
      return undefined;
    }
    return { label: "朗读", onClick: () => speech.start(message.id, text) };
  }

  return { snapshot: speech.snapshot, itemId: speech.itemId, actionFor };
}

function readMessageText(message: WechatMessage | undefined, packs: readonly WechatStickerPack[]) {
  if (!message || message.recalled || message.content.type !== "text") {
    return undefined;
  }
  const text = message.content.text.trim();
  return text && !findWechatSticker(packs, message.content.text) ? text : undefined;
}

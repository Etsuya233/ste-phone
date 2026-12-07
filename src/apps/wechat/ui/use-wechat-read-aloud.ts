import { useLayoutEffect } from "react";
import type { ReadAloudController } from "../../../core/speech/read-aloud.ts";
import { usePageReadAloud } from "../../../frontend/use-page-read-aloud.ts";
import type { CharacterProfile } from "../../data-source/public.ts";
import type { WechatConversation, WechatMessage } from "../wechat.ts";
import { findWechatSticker, type WechatStickerPack } from "../wechat-stickers.ts";

export function useWechatReadAloud({
  controller,
  active,
  chatId,
  conversation,
  packs,
  accountId,
  people,
}: {
  controller: ReadAloudController;
  active: boolean;
  chatId: string | null;
  conversation: WechatConversation | undefined;
  packs: readonly WechatStickerPack[];
  accountId: string | undefined;
  people: readonly CharacterProfile[];
}) {
  const sourceKey = JSON.stringify([
    "wechat",
    chatId,
    conversation?.people[0].scopeId,
    conversation?.id,
  ]);
  const speech = usePageReadAloud(controller, active, sourceKey);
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
    if (!message) {
      return undefined;
    }
    if (speech.snapshot && message.id === speech.itemId) {
      const { owner } = speech.snapshot;
      return {
        label: "停止朗读",
        onClick: () => controller.stop(owner),
      };
    }
    const text = readMessageText(message, packs);
    if (!chatId || !conversation || !text) {
      return undefined;
    }
    return {
      label: "朗读",
      onClick: () => speech.start(message.id, text, JSON.stringify([sourceKey, message.id])),
    };
  }

  return {
    snapshot: speech.snapshot,
    itemId: speech.itemId,
    title: currentMessage
      ? readMessageSender(currentMessage, accountId, conversation, people)
      : undefined,
    actionFor,
  };
}

function readMessageSender(
  message: WechatMessage,
  accountId: string | undefined,
  conversation: WechatConversation | undefined,
  people: readonly CharacterProfile[],
) {
  if (message.senderId === accountId) {
    return "我";
  }
  return (
    people.find((person) => person.id === message.senderId)?.name ??
    conversation?.people.find((person) => person.id === message.senderId)?.name ??
    "消息"
  );
}

function readMessageText(message: WechatMessage | undefined, packs: readonly WechatStickerPack[]) {
  if (!message || message.recalled || message.content.type !== "text") {
    return undefined;
  }
  const text = message.content.text.trim();
  return text && !findWechatSticker(packs, message.content.text) ? text : undefined;
}

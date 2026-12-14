import {
  conversationId,
  type WechatData,
  type WechatMessage,
} from "../../src/apps/wechat/wechat.ts";
import type { WechatMessageContent } from "../../src/apps/wechat/wechat-message-content.ts";
import type { WechatStickerPack } from "../../src/apps/wechat/wechat-stickers.ts";
import { previewImage } from "./preview-image-hub.ts";

const sample = previewImage(0, "山间晴日");
export const longWechatStickerPack: WechatStickerPack = {
  name: "长会话",
  enabled: true,
  stickers: [{ label: "远山", description: "一张远山表情", image: sample.imagePath }],
};

export const previewMessageCounts = { long: 5_000, stress: 10_000 } as const;

export function previewWechatLongHistory(mode: keyof typeof previewMessageCounts): WechatData {
  const count = previewMessageCounts[mode];
  const red = { id: "red", name: "小红", scopeId: "preview-space" };
  const blue = { id: "blue", name: "小蓝", scopeId: "preview-space" };
  const now = Date.now();
  const messages: WechatMessage[] = Array.from({ length: count }, (_, index) => ({
    id: "long-" + (index + 1),
    senderId: index % 2 === 0 ? red.id : blue.id,
    content: longMessageContent(index + 1),
    createdAt: new Date(now - (count - index) * 60_000).toISOString(),
    ...(index === count - 12 ? { recalled: true } : {}),
  }));
  return {
    version: 6,
    account: red,
    conversations: [
      {
        id: conversationId(red.scopeId, red.id, blue.id),
        people: [red, blue],
        messages,
        memoryBarriers: [
          { id: "long-barrier", afterMessageId: `long-${count / 2 - 1}`, enabled: true },
        ],
        pendingCompletedThrough: { red: `long-${count - 1}`, blue: `long-${count}` },
      },
    ],
  };
}

function longMessageContent(number: number): WechatMessageContent {
  switch (number % 16) {
    case 3:
      return {
        type: "image",
        description: "山间晴日 " + number,
        prompt: sample.prompt,
        image: { source: "hub", id: sample.id, imagePath: sample.imagePath },
      };
    case 5:
      return { type: "text", text: "[[sticker:长会话:远山]]" };
    case 8:
      return { type: "text", text: ("长消息 " + number + "，用于检查换行与定位。").repeat(9) };
    default:
      return { type: "text", text: "历史消息 " + number };
  }
}

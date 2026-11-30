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

export function previewWechatLongHistory(): WechatData {
  const red = { id: "red", name: "小红", scopeId: "preview-space" };
  const blue = { id: "blue", name: "小蓝", scopeId: "preview-space" };
  const now = Date.now();
  const messages: WechatMessage[] = Array.from({ length: 5_000 }, (_, index) => ({
    id: "long-" + (index + 1),
    senderId: index % 2 === 0 ? red.id : blue.id,
    content: longMessageContent(index + 1),
    createdAt: new Date(now - (5_000 - index) * 60_000).toISOString(),
    ...(index === 4_988 ? { recalled: true } : {}),
  }));
  return {
    version: 6,
    account: red,
    conversations: [
      {
        id: conversationId(red.scopeId, red.id, blue.id),
        people: [red, blue],
        messages,
        memoryBarriers: [{ id: "long-barrier", afterMessageId: "long-2499", enabled: true }],
        pendingCompletedThrough: { red: "long-4999", blue: "long-5000" },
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

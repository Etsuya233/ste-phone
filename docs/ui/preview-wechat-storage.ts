import type { WechatStorage } from "../../src/apps/wechat/ports/wechat-storage.ts";
import { readWechatData, validateWechatData } from "../../src/apps/wechat/wechat-migrations.ts";
import { previewWechatLongHistory } from "./preview-wechat-long.ts";
import { previewWechatMoments } from "./preview-wechat-moments.ts";
import { previewContextWechat } from "./preview-phone-context.ts";

/** 预览消息独立保存，刷新仍可回看，绝不接触宿主聊天。 */
export function createPreviewWechatStorage(
  mode: string | null,
  momentsMode?: string | null,
  contextChatId?: string,
): WechatStorage {
  const stress = mode === "stress" || momentsMode === "stress";
  const photos = momentsMode === "photos";
  const prefix = stress ? "stress:" : mode === "long" ? "long:" : photos ? "photos:" : "";
  const key = (chatId: string) => `ste-phone-preview-wechat:${prefix}${chatId}`;
  // 样例只初始化普通预览的空聊天。模拟保存失败和延迟仅作用于用户操作。
  if (contextChatId !== undefined && !prefix && localStorage.getItem(key(contextChatId)) === null) {
    localStorage.setItem(key(contextChatId), JSON.stringify(previewContextWechat()));
  }
  return {
    read(chatId) {
      const text = localStorage.getItem(key(chatId));
      if (!text && stress) {
        const samples = previewWechatMoments().moments!["preview-space"]!;
        const posts = Array.from({ length: 1_000 }, (_, index) => ({
          ...samples[index % samples.length]!,
          id: `moment-${index}`,
          text: `动态 ${index + 1}`,
          comments: [],
        }));
        return { ...previewWechatLongHistory("stress"), moments: { "preview-space": posts } };
      }
      if (!text) {
        return mode === "long"
          ? previewWechatLongHistory("long")
          : momentsMode === "demo" || photos
            ? previewWechatMoments(photos)
            : null;
      }
      return readWechatData(JSON.parse(text));
    },
    async write(chatId, data, signal) {
      signal?.throwIfAborted();
      validateWechatData(data);
      if (
        momentsMode === "image-save-error" &&
        Object.values(data.moments ?? {}).some((moments) =>
          moments.some((moment) =>
            moment.media.some((item) => item.type === "image" && item.image),
          ),
        )
      ) {
        throw new Error("模拟朋友圈图片关联保存失败");
      }
      if (mode === "save-error" || momentsMode === "save-error") {
        throw new Error("模拟微信保存失败");
      }
      if (mode === "slow-save" || momentsMode === "slow-save") {
        await new Promise<void>((resolve) => setTimeout(resolve, 2500));
      }
      localStorage.setItem(key(chatId), JSON.stringify(data));
    },
  };
}

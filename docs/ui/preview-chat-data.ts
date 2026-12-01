import type { ChatContext } from "../../src/core/chat/public.ts";
import { createStChatMetadataStorage } from "../../src/infrastructure/host/chat-metadata-storage.ts";
import type { StChatSaveContext } from "../../src/infrastructure/host/chat-metadata-storage.ts";
import { previewWechatMoments } from "./preview-wechat-moments.ts";

export function createPreviewChatData(chat: ChatContext) {
  const key = "ste-phone-preview-chat-data";
  const saved = localStorage.getItem(key);
  const chatMetadata: Record<string, unknown> =
    saved === null ? { ste_phone: { wechat: previewWechatMoments() } } : JSON.parse(saved);
  const context: StChatSaveContext = {
    chatId: chat.getSnapshot()!.name,
    characterId: 0,
    characters: [{ avatar: "preview.png", name: "预览角色" }],
    chat: [],
    chatMetadata,
    getRequestHeaders: () => ({ "Content-Type": "application/json" }),
    eventSource: { on() {}, removeListener() {} },
    eventTypes: { CHAT_CHANGED: "", CHAT_RENAMED: "", CHARACTER_RENAMED: "", GROUP_UPDATED: "" },
  };
  return createStChatMetadataStorage(
    () => context,
    chat,
    async (_url, request) => {
      // 模拟 ST 聊天头持久化，应用与备份共享同一份数据和保存队列。
      const { chat } = JSON.parse(request!.body as string);
      localStorage.setItem(key, JSON.stringify(chat[0].chat_metadata));
      return new Response(null, { status: 200 });
    },
  );
}

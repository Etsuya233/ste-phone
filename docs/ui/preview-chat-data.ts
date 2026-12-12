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
    characters: [{ avatar: "preview.png" }],
    chatMetadata,
    eventSource: { on() {}, removeListener() {} },
    eventTypes: { CHAT_CHANGED: "", CHAT_RENAMED: "", CHARACTER_RENAMED: "", GROUP_UPDATED: "" },
  };

  const storage = createStChatMetadataStorage(() => context, chat);
  // 独立预览仅模拟同页发布；不连接生产 Storage 或宿主。
  storage.connect(
    {
      version: 1,
      register: () => ({
        async publish(fields) {
          localStorage.setItem(key, JSON.stringify({ ...chatMetadata, ...fields }));
          Object.assign(chatMetadata, fields);
        },
        async protect() {
          localStorage.setItem(key + "-before", JSON.stringify(chatMetadata));
        },
        dispose() {},
      }),
    },
    () => {},
  );
  return storage;
}

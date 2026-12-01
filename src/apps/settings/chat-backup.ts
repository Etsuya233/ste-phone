import type { PhoneChat } from "../../core/chat/public.ts";

export interface ChatBackupStorage {
  readSavedPhone(target: PhoneChat): unknown;
  /** 成功后调用方必须刷新页面，结束持有旧数据的应用会话。 */
  replaceSavedPhone(
    target: PhoneChat,
    replacement: Record<string, unknown>,
    assertCanRestore?: () => void,
  ): Promise<void>;
}

const format = "ste-phone-chat-backup";

interface ChatBackup {
  readonly format: typeof format;
  readonly version: 1;
  readonly sourceChat: PhoneChat;
  readonly exportedAt: string;
  readonly ste_phone: Record<string, unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function createChatBackup(sourceChat: PhoneChat, saved: unknown): ChatBackup {
  if (!isRecord(saved)) {
    throw new Error("当前聊天的小手机数据格式无效");
  }
  return {
    format,
    version: 1,
    sourceChat,
    exportedAt: new Date().toISOString(),
    ste_phone: saved,
  };
}

export function parseChatBackup(text: string): ChatBackup {
  let backup: unknown;
  try {
    backup = JSON.parse(text);
  } catch {
    throw new Error("无法读取 JSON 备份文件");
  }
  if (!isRecord(backup) || backup.format !== format) {
    throw new Error("请选择小手机聊天数据备份");
  }
  if (backup.version !== 1) {
    throw new Error("此备份版本暂不支持");
  }
  const { sourceChat, exportedAt, ste_phone } = backup;
  if (
    !isRecord(sourceChat) ||
    typeof sourceChat.id !== "string" ||
    !sourceChat.id.trim() ||
    typeof sourceChat.name !== "string" ||
    !sourceChat.name.trim() ||
    typeof exportedAt !== "string" ||
    !Number.isFinite(Date.parse(exportedAt)) ||
    !isRecord(ste_phone)
  ) {
    throw new Error("备份文件缺少有效的来源聊天、导出时间或聊天数据");
  }
  return {
    format,
    version: 1,
    sourceChat: { id: sourceChat.id, name: sourceChat.name },
    exportedAt,
    ste_phone,
  };
}

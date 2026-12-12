import { readDiaryData } from "../../apps/diary/diary.ts";
import { countWechatMessages } from "../../apps/wechat/wechat-migrations.ts";
import type { ChatContext, PhoneChat } from "../../core/chat/public.ts";
import { stChatIdentity, type StChatContext } from "./chat-context.ts";

type Fields = Record<string, unknown>;
export interface StChatSaveContext extends StChatContext {
  readonly chatMetadata: Fields;
}

interface Connection {
  publish(data: Fields, options?: { immediate?: boolean }): Promise<void>;
  protect(): Promise<void>;
  dispose(): void;
}

export interface StorageApi {
  version: number;
  register(adapter: {
    id: "ste-phone";
    keys: ["ste_phone"];
    reloadAfterRestore: true;
    summarize(data: Fields): string;
    restore(data: Fields, assertCurrent: () => void): Promise<"reload">;
  }): Connection;
}

declare global {
  interface Window {
    STE_STORAGE_API?: StorageApi;
  }
}

type MetadataWrite = {
  readonly chatId: string;
  readonly label: string;
  readonly beforeSubmit?: () => void;
} & (
  | { readonly key: string; readonly update: (previous: unknown) => unknown }
  /** 关联数据块的迁移必须同次提交；回调仅返回本次负责的块，不覆盖其他 App。 */
  | { readonly updateBlocks: (previous: Readonly<Fields>) => Fields }
);

function phoneData(data: Fields): Fields {
  const value = data.ste_phone;
  if (value === undefined) {
    return {};
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("小手机聊天数据格式无效");
  }
  return value as Fields;
}

function summarize(data: Fields): string {
  let phone: Fields;
  try {
    phone = phoneData(data);
  } catch {
    return "小手机聊天数据格式无效，无法读取";
  }
  let messages = "0 条消息";
  let entries = "0 篇";
  try {
    if (phone.wechat !== undefined) {
      messages = countWechatMessages(phone.wechat) + " 条消息";
    }
  } catch {
    messages = "数据无法读取";
  }
  try {
    if (phone.diary !== undefined) {
      entries = readDiaryData(phone.diary).entries.length + " 篇";
    }
  } catch {
    entries = "数据无法读取";
  }
  return (
    "微信 " + messages + "，日记 " + entries + "，共 " + Object.keys(phone).length + " 个数据块"
  );
}

export function createStChatMetadataStorage(
  getContext: () => StChatSaveContext,
  chat: ChatContext,
) {
  let loaded = getContext().chatMetadata;
  chat.subscribe(() => {
    loaded = getContext().chatMetadata;
  });
  const pending = new Map<PhoneChat, Promise<void>>();
  // 恢复已经发布但文件未核验时，旧 App 会话不能覆盖候选内容。允许重试恢复。
  const needsReload = new WeakSet<PhoneChat>();
  let restoring: PhoneChat | null = null;
  let connection: Connection | undefined;
  let registrationError = "保存聊天数据需要 STE Storage（API v1），请安装或更新后刷新页面";

  function writable() {
    if (!connection) {
      throw new Error(registrationError);
    }
    return connection;
  }

  function current(target: PhoneChat, label: string) {
    const context = getContext();
    // ST 可能先切换 getContext，再发出 CHAT_CHANGED；同时核对文件归属和打开实例。
    if (chat.getSnapshot() !== target || stChatIdentity(context)?.id !== target.id) {
      throw new Error(`当前聊天已变化，无法读取或保存${label}`);
    }
    // ST 在 CHAT_CHANGED 前就换入聊天头。普通 updateChatMetadata 浅拷贝仍保留 Phone 块。
    const metadata = context.chatMetadata;
    if (metadata.integrity !== loaded.integrity || metadata.ste_phone !== loaded.ste_phone) {
      throw new Error("当前聊天已变化，请等待重新加载");
    }
    loaded = metadata;
    return metadata;
  }

  function targetFor(chatId: string) {
    const target = chat.getSnapshot();
    if (target?.id !== chatId) {
      throw new Error("当前聊天已变化");
    }
    return target;
  }

  async function submit(target: PhoneChat, write: MetadataWrite) {
    write.beforeSubmit?.();
    const phone = phoneData(current(target, write.label));
    const blocks =
      "updateBlocks" in write
        ? write.updateBlocks(phone)
        : { [write.key]: write.update(phone[write.key]) };
    // 发布时同步更新宿主。备份完成后不再回写，即使用户已重新打开同名聊天。
    await writable().publish({ ste_phone: { ...phone, ...blocks } });
  }

  async function replace(
    target: PhoneChat,
    replacement: Fields,
    assertAppsIdle?: () => void,
    assertCurrent?: () => void,
  ) {
    const storage = writable();
    function check() {
      current(target, "聊天数据");
      assertAppsIdle?.();
      assertCurrent?.();
    }
    if (restoring) {
      throw new Error("正在恢复聊天数据");
    }
    check();
    restoring = target;
    try {
      await pending.get(target);
      check();
      // Storage 发起的恢复已保全当前版本。手动导入文件时由 Phone 主动请求保全。
      if (!assertCurrent) {
        await storage.protect();
        check();
      }
      const verified = storage.publish({ ste_phone: replacement }, { immediate: true });
      needsReload.add(target);
      await verified;
      current(target, "聊天数据");
    } catch (failure) {
      if (needsReload.has(target) && chat.getSnapshot() === target) {
        throw new Error(
          `恢复尚未确认，请重试恢复或刷新后核对聊天文件。原应用已暂停写入。\n${String(failure)}`,
          { cause: failure },
        );
      }
      throw failure;
    } finally {
      restoring = null;
    }
  }

  function connect(api: StorageApi | undefined, assertAppsIdle: () => void) {
    if (api?.version !== 1 || typeof api.register !== "function") {
      return;
    }
    try {
      const client = api.register({
        id: "ste-phone",
        keys: ["ste_phone"],
        reloadAfterRestore: true,
        summarize,
        async restore(data, assertCurrent) {
          const target = chat.getSnapshot();
          if (!target) {
            throw new Error("请先打开聊天");
          }
          const phone = phoneData(data);
          // 摘要允许逐项报告损坏；恢复时不能把已知无法读取的数据写回聊天。
          if (phone.wechat !== undefined) {
            countWechatMessages(phone.wechat);
          }
          if (phone.diary !== undefined) {
            readDiaryData(phone.diary);
          }
          await replace(target, phone, assertAppsIdle, assertCurrent);
          return "reload";
        },
      });
      if (typeof client?.publish === "function" && typeof client.protect === "function") {
        connection = client;
      }
    } catch (error) {
      registrationError = `STE Storage 注册失败，无法保存聊天数据：${String(error)}`;
    }
  }

  return {
    connect,
    read(chatId: string, key: string, label: string): unknown {
      return phoneData(current(targetFor(chatId), label))[key];
    },
    readSavedPhone(target: PhoneChat): unknown {
      return phoneData(current(target, "聊天数据"));
    },
    replaceSavedPhone(target: PhoneChat, replacement: Fields, assertCanRestore?: () => void) {
      return replace(target, replacement, assertCanRestore);
    },
    async write(write: MetadataWrite) {
      const target = targetFor(write.chatId);
      if (restoring === target) {
        throw new Error("正在恢复聊天数据，暂时无法保存");
      }
      if (needsReload.has(target)) {
        throw new Error("已替换聊天数据，请刷新后再保存");
      }
      const previous = pending.get(target);
      const saving = previous ? previous.then(() => submit(target, write)) : submit(target, write);
      const release = () => {
        if (pending.get(target) === tail) {
          pending.delete(target);
        }
      };
      const tail = saving.then(release, release);
      pending.set(target, tail);
      await saving;
    },
  };
}

export type StChatMetadataStorage = ReturnType<typeof createStChatMetadataStorage>;

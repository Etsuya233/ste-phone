import type { BrowserActivity } from "./browser-service.ts";
import type { BrowserData, WebsiteTurn } from "./browser.ts";

interface Conversation {
  readonly sessionId?: string;
  readonly turns: readonly WebsiteTurn[];
  readonly activity?: BrowserActivity;
}

/** 对话仅存本机，按 ST 聊天与作品隔离；空记录也保留，防止旧宿主记录重新出现。 */
export class BrowserConversations {
  readonly #storage: Pick<Storage, "getItem" | "setItem">;

  constructor(storage: Pick<Storage, "getItem" | "setItem">) {
    this.#storage = storage;
  }

  read(chatId: string): Map<string, Conversation> {
    const value = this.#storage.getItem(this.key(chatId));
    const entries: [string, Conversation][] = value === null ? [] : JSON.parse(value);
    return new Map(
      entries.map(([id, conversation]) => [
        id,
        {
          ...conversation,
          activity:
            conversation.activity?.status === "running"
              ? { ...conversation.activity, status: "stopped" }
              : conversation.activity,
        },
      ]),
    );
  }

  write(chatId: string, workId: string, conversation: Conversation): void {
    const conversations = this.read(chatId);
    conversations.set(workId, conversation);
    this.#storage.setItem(this.key(chatId), JSON.stringify([...conversations]));
  }

  discard(chatId: string, workId: string): void {
    const conversations = this.read(chatId);
    if (conversations.delete(workId)) {
      this.#storage.setItem(this.key(chatId), JSON.stringify([...conversations]));
    }
  }

  restore(chatId: string, data: BrowserData) {
    const conversations = this.read(chatId);
    const activities = new Map<string, BrowserActivity>();
    const sessionIds = new Map<string, string>();
    let migrated = false;
    const works = data.works.map((work) => {
      const conversation = conversations.get(work.id);
      if (conversation) {
        if (conversation.sessionId) {
          sessionIds.set(work.id, conversation.sessionId);
        }
        if (conversation.activity) {
          activities.set(work.id, conversation.activity);
        }
        return { ...work, turns: conversation.turns };
      }
      if (work.turns.length) {
        conversations.set(work.id, { turns: work.turns });
        migrated = true;
      }
      return work;
    });
    // 首次打开时将旧作品内的对话迁移到本机；作品下次保存时移除宿主副本。
    if (migrated) {
      this.#storage.setItem(this.key(chatId), JSON.stringify([...conversations]));
    }
    return { saved: { ...data, works }, activities, sessionIds };
  }

  private key(chatId: string): string {
    return `ste-phone:browser-conversations:${chatId}`;
  }
}

export interface ReplyDraft {
  readonly text: string;
  readonly target: string | null;
}

const empty: ReplyDraft = { text: "", target: null };

/** 每个资料空间有一份评论草稿，同一帖子从主页和个人页进入时共享。 */
export class CampusReplyDrafts {
  readonly #drafts = new Map<string, ReplyDraft>();
  readonly #listeners = new Set<() => void>();
  subscribe = (notify: () => void) => {
    this.#listeners.add(notify);
    return () => {
      this.#listeners.delete(notify);
    };
  };
  read(account: string | null, post: string) {
    return this.#drafts.get(JSON.stringify([account, post])) ?? empty;
  }
  change(account: string, post: string, draft: ReplyDraft) {
    const key = JSON.stringify([account, post]);
    if (!draft.text && !draft.target) {
      this.#drafts.delete(key);
    } else {
      this.#drafts.set(key, draft);
    }
    this.#listeners.forEach((notify) => notify());
  }
  sent(account: string, post: string, submitted: ReplyDraft) {
    if (this.read(account, post) === submitted) {
      this.change(account, post, empty);
    }
  }
}

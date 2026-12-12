export interface PhoneChat {
  readonly id: string;
  readonly name: string;
}

export interface ChatContext {
  /** 每次打开聊天提供新快照，包括同名重载。仅在快照变化时通知订阅者。 */
  getSnapshot(): PhoneChat | null;
  subscribe(listener: () => void): () => void;
}

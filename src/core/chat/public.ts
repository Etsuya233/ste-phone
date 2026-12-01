export interface PhoneChat {
  readonly id: string;
  readonly name: string;
}

export interface ChatContext {
  /** 同一聊天保持快照实例稳定。切走后重新打开时会提供新实例。 */
  getSnapshot(): PhoneChat | null;
  subscribe(listener: () => void): () => void;
}

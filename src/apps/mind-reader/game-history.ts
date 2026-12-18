import type {
  AssistantMessage,
  Message,
  ToolResultMessage,
  UserMessage,
} from "@earendil-works/pi-ai";

// 只缓存已完成的剧情查询。动作始终从已保存的事件读取，未播放的猜测不会进入下一轮。
export class GameHistory {
  messages: Message[] = [];
  offset = 0;

  reset() {
    this.messages = [];
    this.offset = 0;
  }

  recordQueries(
    input: UserMessage,
    eventCount: number,
    reply: AssistantMessage,
    results: ToolResultMessage[],
  ) {
    const queries = results.filter((result) => result.toolName !== "submit_actions");
    if (!queries.length) {
      return;
    }
    if (!this.messages.includes(input)) {
      this.messages.push(input);
    }
    // 同批可能同时提交动作和查询。只保留成对的查询调用与结果，不保留动作草稿和推理。
    if (queries.length !== results.length) {
      const content = reply.content.filter(
        (part) => part.type === "toolCall" && part.name !== "submit_actions",
      );
      reply = { ...reply, content };
    }
    this.messages.push(reply, ...queries);
    this.offset = eventCount;
  }
}

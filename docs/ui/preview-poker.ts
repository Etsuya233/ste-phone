import { contentText, type Message, type ToolCall } from "@earendil-works/pi-ai";
import { seenTurn } from "../../src/apps/poker/agent/protocol.ts";
import type { Play, TableEvent } from "../../src/apps/poker/domain.ts";

const replies = [
  "先看看你们怎么出。",
  "别急，好牌还在后面呢。",
  "我在听，轮到谁了？",
  "这局我可不会让牌。",
];

/** 仅替代模型。模拟玩家通过正式工具查询和出牌，看到的输入与真实连接相同。 */
export function previewPokerReply(messages: Message[]): ToolCall | string {
  const opening = messages.find((m) => m.role === "user")!;
  const { seat } = JSON.parse(contentText(opening.content)) as { seat: number };
  const act = (name: string, args: ToolCall["arguments"] = {}): ToolCall => ({
    type: "toolCall",
    id: `poker-${seat}-${messages.length}`,
    name,
    arguments: args,
  });
  const last = messages.at(-1)!;
  if (last.role === "user") {
    const event = JSON.parse(contentText(last.content)) as TableEvent | { type: "opening" };
    if (event.type === "say" && !replies.includes(event.text)) {
      return act("say", { text: replies[seat]! });
    }
    if (event.type === "opening" && seat === 1) {
      return act("say", { text: replies[1]! });
    }
  }
  if (seenTurn(messages, seat) < 0) {
    return "等待出牌。";
  }
  if (last.role !== "toolResult" || last.toolName !== "list_legal_plays" || last.isError) {
    return act("list_legal_plays");
  }
  const { summary } = JSON.parse(contentText(last.content)) as {
    summary: { example: Omit<Play, "handType"> }[];
  };
  const choice = summary.sort((a, b) => b.example.cards.length - a.example.cards.length)[0];
  return choice ? act("play_cards", choice.example) : act("skip_turn");
}

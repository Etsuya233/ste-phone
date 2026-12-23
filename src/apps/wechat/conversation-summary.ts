import { canReadWechatGroup } from "./wechat-group.ts";
import { describeWechatMessageContent } from "./wechat-message-content.ts";
import type { WechatConversation, WechatData } from "./wechat.ts";

export function visibleConversations({ account, conversations }: WechatData) {
  if (!account) {
    return [];
  }
  return conversations
    .filter((item) =>
      item.kind === "group"
        ? canReadWechatGroup(item, account)
        : item.messages.length > 0 &&
          item.people.some((p) => p.id === account.id && p.scopeId === account.scopeId),
    )
    .toSorted(
      (a, b) =>
        (Date.parse(b.messages.at(-1)?.createdAt ?? "") || 0) -
        (Date.parse(a.messages.at(-1)?.createdAt ?? "") || 0),
    );
}
export function conversationSummary(conversation: WechatConversation) {
  const last = conversation.messages.at(-1);
  if (!last) {
    return "";
  }
  if (last.recalled) {
    return "消息已撤回";
  }
  return last.content.type === "text"
    ? last.content.text
    : describeWechatMessageContent(last.content);
}

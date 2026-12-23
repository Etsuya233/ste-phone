import test from "node:test";
import assert from "node:assert/strict";
import { conversationSummary, visibleConversations } from "./conversation-summary.ts";
import type { WechatConversation, WechatPerson } from "./wechat.ts";

test("conversation previews respect account, space, message order and recalls", () => {
  const account = { scopeId: "here", id: "me", name: "我" };
  function chat(id: string, owner: WechatPerson, day: number): WechatConversation {
    return {
      id,
      people: [owner, { scopeId: owner.scopeId, id: "other", name: "朋友" }],
      messages: [
        {
          id: "msg",
          senderId: "other",
          createdAt: "2026-12-0" + day,
          content: { type: "text", text: "消息 " + id },
        },
      ],
    };
  }
  const conversations = [
    chat("old", account, 1),
    chat("hidden", { ...account, id: "another" }, 2),
    chat("different", { ...account, scopeId: "away" }, 3),
    chat("new", account, 4),
  ];
  const visible = visibleConversations({ version: 6, account, conversations });
  assert.deepEqual(
    visible.map((c) => c.id),
    ["new", "old"],
  );
  assert.equal(conversationSummary(visible[0]!), "消息 new");
  assert.equal(
    conversationSummary({
      ...visible[0]!,
      messages: [{ ...visible[0]!.messages[0]!, recalled: true }],
    }),
    "消息已撤回",
  );
  assert.deepEqual(visibleConversations({ version: 6, account: null, conversations }), []);
});

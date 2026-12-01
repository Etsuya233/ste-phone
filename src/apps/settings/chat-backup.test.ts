import assert from "node:assert/strict";
import { test } from "node:test";
import { createChatBackup, parseChatBackup } from "./chat-backup.ts";

test("聊天数据备份原样保留未知应用块与引用，并拒绝无法恢复的文件", () => {
  const source = { id: "chat-a", name: "来源聊天" };
  const saved = { futureApp: { ids: ["person-1"], image: "/user/images/xyz.png" } };
  const backup = createChatBackup(source, saved);
  assert.deepEqual(parseChatBackup(JSON.stringify(backup)), backup);
  assert.throws(() => parseChatBackup("invalid"), /JSON/);
  assert.throws(() => parseChatBackup(JSON.stringify({ version: 1 })), /小手机聊天数据备份/);
  assert.throws(() => parseChatBackup(JSON.stringify({ ...backup, version: 2 })), /版本/);
  assert.throws(() => parseChatBackup(JSON.stringify({ ...backup, ste_phone: [] })), /有效/);
});

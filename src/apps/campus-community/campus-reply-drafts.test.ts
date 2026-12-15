import assert from "node:assert/strict";
import test from "node:test";
import { CampusReplyDrafts } from "./campus-reply-drafts.ts";
test("评论草稿按账号和帖子隔离，迟到的保存不清空新内容", () => {
  const drafts = new CampusReplyDrafts();
  const submitted = { target: "first", text: "原稿" };
  drafts.change("red", "one", submitted);
  assert.equal(drafts.read("blue", "one").text, "");
  assert.equal(drafts.read("red", "two").target, null);
  assert.equal(drafts.read("red", "one"), submitted);
  const edited = { target: null, text: "取消回复后继续写" };
  drafts.change("red", "one", edited);
  drafts.sent("red", "one", submitted);
  assert.equal(drafts.read("red", "one"), edited);
  drafts.sent("red", "one", edited);
  assert.deepEqual(drafts.read("red", "one"), { target: null, text: "" });
});

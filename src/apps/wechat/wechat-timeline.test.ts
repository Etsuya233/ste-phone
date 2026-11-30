import assert from "node:assert/strict";
import test from "node:test";
import { buildWechatTimeline } from "./ui/wechat-timeline.ts";
import type { WechatMessage } from "./wechat.ts";

test("the chat timeline keeps stable message keys, original ordinals and time boundaries around barriers", () => {
  const message = (id: string, minute: number): WechatMessage => ({
    id,
    senderId: "person",
    content: { type: "text", text: id },
    createdAt: new Date(2026, 10, 30, 12, minute).toISOString(),
  });
  const messages = [message("a", 1), message("b", 3), message("c", 13)];
  const boundary = (id: string, position: number) => ({
    position,
    barrier: { id, enabled: true, afterMessageId: messages[position - 1]?.id ?? null },
  });
  const rows = buildWechatTimeline(messages, [
    boundary("start", 0),
    boundary("a", 1),
    boundary("same-anchor", 1),
    boundary("end", 3),
  ]);
  assert.deepEqual(
    rows.map(({ key }) => key),
    [
      "barrier:start",
      "message:a",
      "barrier:a",
      "barrier:same-anchor",
      "message:b",
      "message:c",
      "barrier:end",
    ],
  );
  assert.deepEqual(
    rows.flatMap((row) => (row.type === "message" ? [[row.index, row.showTime]] : [])),
    [
      [0, true],
      [1, false],
      [2, true],
    ],
  );
});

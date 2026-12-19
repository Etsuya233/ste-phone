import assert from "node:assert/strict";
import test from "node:test";
import type { AssistantMessage, ToolResultMessage, UserMessage } from "@earendil-works/pi-ai";
import { agentTranscript } from "./agent-transcript.ts";

const labels = [
  { name: "say", label: "发言" },
  { name: "question", label: "正式提问" },
];
const reply: AssistantMessage = {
  role: "assistant",
  timestamp: 1,
  api: "openai-completions",
  provider: "fixture",
  model: "test",
  stopReason: "stop",
  content: [{ type: "text", text: "等你回答。" }],
  usage: {
    input: 20,
    output: 5,
    cacheRead: 10,
    cacheWrite: 0,
    totalTokens: 35,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  },
};
const actions: AssistantMessage = {
  ...reply,
  stopReason: "toolUse",
  content: [
    { type: "thinking", thinking: "思考" },
    { type: "text", text: "工具的旁白" },
    { type: "toolCall", id: "a", name: "say", arguments: { text: "让我猜猜。" } },
    { type: "toolCall", id: "b", name: "question", arguments: { text: "有毛吗？" } },
  ],
};
const result: ToolResultMessage = {
  role: "toolResult",
  timestamp: 2,
  toolCallId: "a",
  toolName: "say",
  content: [{ type: "text", text: "{}" }],
  isError: false,
  details: { questions: 0 },
};

test("同一段过程按调用顺序归并思考、旁白和动作，只把纯文本放在过程外", () => {
  const messages = [
    actions,
    { ...result, toolCallId: "b", toolName: "question", details: { questions: 1 } },
    result,
    reply,
  ];
  const original = structuredClone(messages);
  const [block] = agentTranscript(messages, labels);
  assert.ok(block?.role === "assistant");
  assert.equal(block.text, "等你回答。");
  assert.deepEqual(
    block.steps.map((s) => s.type),
    ["thinking", "text", "tool", "tool"],
  );
  assert.deepEqual(
    block.steps.flatMap((s) => (s.type === "tool" ? [[s.tool.label, s.tool.output]] : [])),
    [
      ["发言 · 让我猜猜。", { questions: 0 }],
      ["正式提问 · 有毛吗？", { questions: 1 }],
    ],
  );
  assert.equal(block.replies.length, 2);
  assert.deepEqual(messages, original);
});

test("Steer 输入保留 Pi 的接收顺序，下一批复用调用 ID 时只更新当前步骤", () => {
  const a: UserMessage = { role: "user", content: "线索一", timestamp: 2 };
  const b: UserMessage = { ...a, content: "线索二" };
  const [before, first, second, after] = agentTranscript(
    [
      actions,
      result,
      { ...result, toolCallId: "b", toolName: "question" },
      reply,
      a,
      b,
      actions,
      { ...result, details: { ok: false } },
    ],
    labels,
  );
  assert.equal(first, a);
  assert.equal(second, b);
  assert.ok(before?.role === "assistant" && after?.role === "assistant");
  assert.equal(before.steps[2]?.type === "tool" && before.steps[2].tool.status, "completed");
  assert.deepEqual(
    after.steps.flatMap((s) => (s.type === "tool" ? [s.tool.status] : [])),
    ["failed", "running"],
  );
});

test("Pi 工具抛错或被取消时展示实际错误正文，忽略空的 details", () => {
  const error = { ...result, isError: true, details: {} };
  const [block] = agentTranscript(
    [
      actions,
      { ...error, content: [{ type: "text", text: "内容不能为空" }] },
      {
        ...error,
        toolCallId: "b",
        toolName: "question",
        content: [{ type: "text", text: "Operation aborted" }],
      },
    ],
    labels,
  );
  assert.ok(block?.role === "assistant");
  assert.deepEqual(
    block.steps.flatMap((s) => (s.type === "tool" ? [[s.tool.status, s.tool.output]] : [])),
    [
      ["failed", "内容不能为空"],
      ["cancelled", "Operation aborted"],
    ],
  );
});

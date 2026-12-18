import test from "node:test";
import assert from "node:assert/strict";
import { Agent } from "@earendil-works/pi-agent-core";
import { Type } from "typebox";
import { normalizeContext, type AssistantMessage } from "@earendil-works/pi-ai";
import { createCompletionModel } from "../../core/ai/agent-run.ts";
import { createStAiTransport } from "./ai-transport.ts";

const model = createCompletionModel("test");
const connection = {
  id: "first",
  baseUrl: "https://example.com/v1",
  apiKey: "",
  customHeaders: {},
};
const done = "data: [DONE]\n\n";
function frame(delta: unknown, finish_reason: string | null = null) {
  return "data: " + JSON.stringify({ choices: [{ delta, finish_reason }] }) + "\n\n";
}
const call = { index: 0, id: "lookup-1", function: { name: "lookup", arguments: "{}" } };
const finish = frame({ content: "完成" }, "stop") + done;

function roundtrip(first: string, retry = false) {
  const requests: { messages: Record<string, unknown>[] }[] = [];
  let executions = 0;
  const thinking: string[] = [];
  const transport = createStAiTransport(() => ({}), {
    log() {},
    fetchImpl: async (_, init) => {
      requests.push(JSON.parse(init!.body as string));
      if (retry && requests.length === 2) {
        return new Response("busy", { status: 503 });
      }
      return new Response(requests.length === 1 ? first : finish);
    },
  });
  const stream = transport.createStream(connection);
  const agent = new Agent({
    initialState: {
      model,
      tools: [
        {
          name: "lookup",
          label: "查询",
          description: "查询",
          parameters: Type.Object({}),
          execute: async () => {
            executions++;
            return { content: [{ type: "text", text: "结果" }], details: {} };
          },
        },
      ],
    },
    streamFn: (model, context, options) => stream(model, context, { ...options, maxRetries: 1 }),
  });
  agent.subscribe((event) => {
    if (event.type === "message_update" && event.assistantMessageEvent.type === "thinking_delta") {
      thinking.push(event.assistantMessageEvent.delta);
    }
  });
  return agent.prompt("查询").then(() => ({
    requests,
    executions,
    thinking: thinking.join(""),
    reply: agent.state.messages.at(-1) as AssistantMessage,
    assistant: requests[1]?.messages.find((m) => m.role === "assistant"),
  }));
}

for (const field of ["reasoning_content", "reasoning", "reasoning_text", "thinking"]) {
  test("工具轮次按原字段回传 " + field, async () => {
    const wire =
      frame({ [field]: "先" }) +
      frame({ [field]: "查" }) +
      frame({ tool_calls: [call] }, "tool_calls") +
      done;
    const result = await roundtrip(wire);
    assert.equal(result.thinking, "先查");
    assert.equal(result.executions, 1);
    assert.equal(result.assistant?.[field], "先查");
    if (field !== "reasoning_content") {
      assert.equal(result.assistant?.reasoning_content, undefined);
    }
  });
}

test("合并带签名思考，按工具 ID 回传 Google 签名，503 重试不再执行工具", async () => {
  const block = { type: "reasoning.text", index: 0, id: "a" };
  const encrypted = { type: "reasoning.encrypted", data: "opaque", id: call.id };
  const extra_content = { google: { thought_signature: "gemini" } };
  const wire =
    frame({
      reasoning_content: "先查",
      reasoning: "先查",
      reasoning_details: [{ ...block, text: "先" }],
    }) +
    frame({
      reasoning_details: [
        { ...block, text: "查" },
        { type: "reasoning.summary", summary: "摘要" },
      ],
      tool_calls: [call],
    }) +
    frame(
      {
        reasoning_details: [{ ...block, signature: "signed" }, encrypted],
        tool_calls: [{ index: 0, extra_content }],
      },
      "tool_calls",
    ) +
    done;
  const result = await roundtrip(wire, true);
  assert.equal(result.thinking, "先查");
  assert.equal(result.executions, 1);
  assert.equal(result.reply.stopReason, "stop");
  assert.equal(result.requests.length, 3);
  assert.deepEqual(result.requests[1], result.requests[2]);
  assert.deepEqual(result.assistant?.reasoning_details, [
    { ...block, text: "先查", signature: "signed" },
    { type: "reasoning.summary", summary: "摘要" },
    encrypted,
  ]);
  assert.equal(result.assistant?.reasoning_content, undefined);
  assert.deepEqual(result.assistant?.tool_calls, [
    { id: call.id, type: "function", function: call.function, extra_content },
  ]);
});

test("无参工具允许上游显式返回空参数字符串", async () => {
  const result = await roundtrip(
    frame(
      { tool_calls: [{ ...call, function: { name: "lookup", arguments: "" } }] },
      "tool_calls",
    ) + done,
  );
  assert.equal(result.executions, 1);
  assert.equal(result.reply.stopReason, "stop");
});
for (const [label, calls, reason] of [
  ["重复 ID", [call, { ...call, index: 1 }], "tool_calls"],
  ["相同 index 的 ID 冲突", [call, { ...call, id: "another" }], "tool_calls"],
  ["截断的参数", [{ ...call, function: { name: "lookup", arguments: '{"x":' } }], "length"],
  ["达到上限但参数恰好完整", [call], "length"],
  ["不完整 JSON", [{ ...call, function: { name: "lookup", arguments: '{"x":' } }], "tool_calls"],
  ["缺少参数", [{ ...call, function: { name: "lookup" } }], "tool_calls"],
] as const) {
  test(label + " 时停止，不执行工具或发起下一轮", async () => {
    const result = await roundtrip(frame({ tool_calls: calls }, reason) + done);
    assert.equal(result.executions, 0);
    assert.equal(result.requests.length, 1);
    assert.equal(result.reply.stopReason, "error");
  });
}

test("仅有 DONE 或仅有结束原因均可完成，缺少两者仍按断流处理", async () => {
  for (const wire of [
    frame({ content: "完成" }) + done,
    frame({ content: "完成" }, "stop").trimEnd(),
  ]) {
    assert.equal((await roundtrip(wire)).reply.stopReason, "stop");
  }
  assert.equal((await roundtrip(frame({ content: "中断" }))).reply.stopReason, "error");
});

test("同模型同地址的不同连接、修改地址、切换模型和旧历史都不回传思考", async () => {
  const history: Record<string, unknown>[][] = [];
  const transport = createStAiTransport(() => ({}), {
    log() {},
    fetchImpl: async (_, init) => {
      history.push(JSON.parse(init!.body as string).messages);
      return new Response(frame({ reasoning: "私有思考", content: "正文" }, "stop") + done);
    },
  });
  const stream = transport.createStream(connection);
  const reply = await (await stream(model, normalizeContext({ messages: [] }))).result();
  const old = structuredClone(reply) as AssistantMessage & { stChatCompletions?: unknown };
  delete old.stChatCompletions;
  for (const [nextModel, nextConnection, message] of [
    [model, { ...connection, id: "other" }, reply],
    [model, { ...connection, baseUrl: "https://other.example.com" }, reply],
    [createCompletionModel("other"), connection, reply],
    [model, connection, old],
    [model, connection, { ...reply, stopReason: "length" }],
  ] as const) {
    const result = await (
      await transport.createStream(nextConnection)(
        nextModel,
        normalizeContext({ messages: [message] }),
      )
    ).result();
    assert.equal(result.stopReason, "stop");
    assert.deepEqual(history.at(-1), [{ role: "assistant", content: "正文" }]);
  }
  await (await stream(model, normalizeContext({ messages: [reply] }))).result();
  assert.deepEqual(history.at(-1), [{ role: "assistant", content: "正文", reasoning: "私有思考" }]);
});

test("并行工具按索引接收乱序签名，独立的签名思考块不合并", async () => {
  const details = ["A", "B"].map((signature) => ({
    type: "reasoning.text",
    id: null,
    text: "内容",
    signature,
  }));
  const signature = (index: number) => ({
    index,
    extra_content: { google: { thought_signature: "sig" + index } },
  });
  const wire =
    frame({
      tool_calls: [call, { ...call, id: "lookup-2", index: 1 }],
      reasoning_details: details,
    }) +
    frame({ tool_calls: [signature(1), signature(0)] }, "tool_calls") +
    done;
  const result = await roundtrip(wire);
  assert.equal(result.executions, 2);
  assert.deepEqual(result.assistant?.reasoning_details, details);
  assert.deepEqual(
    result.assistant?.tool_calls,
    [call.id, "lookup-2"].map((id, index) => ({
      id,
      type: "function",
      function: call.function,
      extra_content: signature(index).extra_content,
    })),
  );
});

test("重试等待期间取消会终止当前轮次", async () => {
  const controller = new AbortController();
  const scheduled = Promise.withResolvers<void>();
  let count = 0;
  const stream = createStAiTransport(() => ({}), {
    log(entry) {
      if (entry.event === "retry") {
        scheduled.resolve();
      }
    },
    fetchImpl: async () => {
      count++;
      return new Response("busy", { status: 503 });
    },
  }).createStream(connection);
  const response = await stream(
    model,
    normalizeContext({
      messages: [],
      tools: [{ name: "lookup", description: "查询", parameters: Type.Object({}) }],
    }),
    { signal: controller.signal, maxRetries: 1 },
  );
  await scheduled.promise;
  controller.abort();
  assert.equal((await response.result()).stopReason, "aborted");
  assert.equal(count, 1);
});

test("额度不足、鉴权失败和已有部分输出的断流都不自动重试", async () => {
  for (const response of [
    new Response("额度不足", { status: 429 }),
    new Response('{"error":{"code":"insufficient_quota"}}', { status: 429 }),
    new Response("not authorized", { status: 401 }),
    new Response(frame({ content: "已输出" })),
  ]) {
    let count = 0;
    const stream = createStAiTransport(() => ({}), {
      log() {},
      fetchImpl: async () => {
        count++;
        return response;
      },
    }).createStream(connection);
    const reply = await (
      await stream(
        model,
        normalizeContext({
          messages: [],
          tools: [{ name: "lookup", description: "查询", parameters: Type.Object({}) }],
        }),
        { maxRetries: 1 },
      )
    ).result();
    assert.equal(reply.stopReason, "error");
    assert.equal(count, 1);
  }
});

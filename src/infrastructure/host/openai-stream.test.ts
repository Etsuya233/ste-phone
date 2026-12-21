import assert from "node:assert/strict";
import test from "node:test";
import { normalizeContext } from "@earendil-works/pi-ai";
import { createStAiTransport } from "./ai-transport.ts";
import { createCompletionModel } from "../../core/ai/agent-run.ts";

async function readOpenAiTextStream(
  response: Response,
  signal: AbortSignal,
  onText: (text: string) => void,
  started?: () => void,
) {
  const transport = createStAiTransport(() => ({}), {
    fetchImpl: async () => {
      started?.();
      return response;
    },
    log() {},
  });
  const stream = await transport.createStream({
    id: "test-connection",
    baseUrl: "https://example.com",
    apiKey: "",
    customHeaders: {},
  })(createCompletionModel("test"), normalizeContext({ messages: [] }), { signal });
  let text = "";
  for await (const event of stream) {
    if (event.type === "text_delta") {
      text += event.delta;
      onText(text);
    }
  }
  const output = await stream.result();
  if (output.stopReason === "aborted") {
    throw signal.reason;
  }
  if (output.stopReason === "error") {
    throw new Error(output.errorMessage);
  }
  return { text, truncated: output.stopReason === "length" };
}

const encoder = new TextEncoder();
const textEvent = (text: string) =>
  `data: ${JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: null }] })}\n\n`;
const finish = (reason = "stop") =>
  `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: reason }] })}\n\ndata: [DONE]\n\n`;

function streamedResponse(bytes: Uint8Array[], close = true, onCancel = () => {}) {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of bytes) {
          controller.enqueue(chunk);
        }
        if (close) {
          controller.close();
        }
      },
      cancel: onCancel,
    }),
    { headers: { "Content-Type": "text/event-stream" } },
  );
}

test("OpenAI SSE handles UTF-8 and CRLF boundaries, and multiline data", async () => {
  const wire = (
    ": heartbeat\n\n" +
    textEvent("你好") +
    'data: {"choices":\ndata: [{"delta":{"content":"！"},"finish_reason":null}]}\n\n' +
    finish()
  ).replaceAll("\n", "\r\n");
  const bytes = encoder.encode(wire);
  const chunks = [...bytes].map((byte) => Uint8Array.of(byte));
  const updates: string[] = [];
  const result = await readOpenAiTextStream(
    streamedResponse(chunks),
    new AbortController().signal,
    (text) => updates.push(text),
  );
  assert.deepEqual(result, { text: "你好！", truncated: false });
  assert.deepEqual(updates, ["你好", "你好！"]);
});

test("OpenAI text SSE marks output length and accepts a trailing usage-only event", async () => {
  const wire =
    textEvent("short") +
    'data: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\n' +
    'data: {"choices":[],"usage":{"completion_tokens":64}}\n\n' +
    "data: [DONE]\n\n";
  assert.deepEqual(
    await readOpenAiTextStream(
      streamedResponse([encoder.encode(wire)]),
      new AbortController().signal,
      () => {},
    ),
    { text: "short", truncated: true },
  );
});

test("OpenAI text SSE consumes final text while keeping reasoning out of text updates", async () => {
  const wire =
    'data: {"choices":[{"delta":{"reasoning_content":"private-thought"}}]}\n\n' +
    'data: {"choices":[{"delta":{"thinking":"another-private-thought","content":"最终"}}]}\n\n' +
    'data: {"choices":[{"delta":{"reasoning_content":"","content":"正文"}}]}\n\n' +
    finish();
  const updates: string[] = [];
  const result = await readOpenAiTextStream(
    streamedResponse([...encoder.encode(wire)].map((byte) => Uint8Array.of(byte))),
    new AbortController().signal,
    (text) => updates.push(text),
  );
  assert.deepEqual(result, { text: "最终正文", truncated: false });
  assert.deepEqual(updates, ["最终", "最终正文"]);
});

test("transport preserves a thinking-only reply for the application to assess", async () => {
  assert.deepEqual(
    await readOpenAiTextStream(
      streamedResponse([
        encoder.encode(
          'data: {"choices":[{"delta":{"reasoning_content":"thought"}}]}\n\n' + finish(),
        ),
      ]),
      new AbortController().signal,
      () => {},
    ),
    { text: "", truncated: false },
  );
});

test("OpenAI text SSE rejects errors, missing termination and unsupported protocol content", async () => {
  const failures = [
    [textEvent("partial"), /finish_reason/],
    [textEvent("partial") + finish("content_filter"), /content_filter/],
    ['data: {"error":{"message":"rate limit"}}\n\n', /rate limit/],
    ["data: {broken}\n\n", /JSON|broken/],
    ['data: {"choices":[{"delta":{"tool_calls":{}}}]}\n\n', /tool_calls/],
    ['data: {"choices":[{"delta":{"content":[]}}]}\n\n', /finish_reason/],
  ] as const;
  for (const [wire, pattern] of failures) {
    await assert.rejects(
      readOpenAiTextStream(
        streamedResponse([encoder.encode(wire)]),
        new AbortController().signal,
        () => {},
      ),
      pattern,
    );
  }
});

test("OpenAI text SSE abort cancels a pending read", async () => {
  const controller = new AbortController();
  let canceled = false;
  const started = Promise.withResolvers<void>();
  const completion = readOpenAiTextStream(
    streamedResponse([], false, () => {
      canceled = true;
    }),
    controller.signal,
    () => {},
    started.resolve,
  );
  await started.promise;
  controller.abort();
  await assert.rejects(completion, { name: "AbortError" });
  assert.equal(canceled, true);
});

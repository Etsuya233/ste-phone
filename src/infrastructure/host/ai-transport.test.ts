import assert from "node:assert/strict";
import test from "node:test";
import { normalizeContext, type Model } from "@earendil-works/pi-ai";
import { createStAiTransport } from "./ai-transport.ts";
const model: Model<"openai-completions"> = {
  id: "application-model",
  name: "Application",
  api: "openai-completions",
  provider: "application",
  baseUrl: "unused",
  reasoning: false,
  input: ["text"],
  contextWindow: 0,
  maxTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
};
const wire =
  'data: {"choices":[{"delta":{"content":"Hi"},"finish_reason":null}]}\n\ndata: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';

test("ST Custom sends session settings only to the intended upstream and retains reasoning", async () => {
  const input = { id: "proxy", baseUrl: "https://example.com", apiKey: "key", customHeaders: {} };
  const sent: Record<string, string>[] = [];
  const transport = createStAiTransport(() => ({ "X-CSRF-Token": "st" }), {
    log: () => {},
    fetchImpl: async (_, init) => {
      assert.deepEqual(init!.headers, { "X-CSRF-Token": "st" });
      sent.push(JSON.parse(init!.body as string));
      return new Response(wire);
    },
  });
  for (const [spec, expected] of [
    [{ baseUrl: "https://api.openai.com/v1" }, "body"],
    [{ sessionMode: "openai" }, "body"],
    [{ sessionMode: "opencode" }, { "x-opencode-session": "abc" }],
    [{ sessionMode: "custom", sessionHeader: "X-Chat" }, { "X-Chat": "abc" }],
    [
      { sessionMode: "commandcode", customHeaders: { "commandcode-session-ID": "mine" } },
      { "commandcode-session-ID": "mine" },
    ],
    [{ baseUrl: "https://opencode.ai/zen/v1", sessionMode: "off" }, {}],
    [{ baseUrl: "https://api.openai.com.example.org/v1" }, {}],
  ] as const) {
    const stream = transport.createStream({ ...input, ...spec });
    const result = await (
      await stream(model, normalizeContext({ messages: [] }), {
        sessionId: "abc",
        reasoning: "low",
      })
    ).result();
    assert.equal(result.stopReason, "stop");
    const body = sent.shift()!;
    assert.deepEqual(JSON.parse(body.custom_include_headers!), {
      Authorization: "Bearer key",
      ...(expected === "body" ? {} : expected),
    });
    assert.deepEqual(JSON.parse(body.custom_include_body!), {
      reasoning_effort: "low",
      ...(expected === "body" ? { prompt_cache_key: "abc" } : {}),
    });
    assert.equal(body.prompt_cache_key, undefined);
  }
});

test("牌桌沿用统一日志并关联请求和座位", async () => {
  for (const status of [200, 400, "abort"] as const) {
    const controller = new AbortController();
    const logs: Readonly<Record<string, unknown>>[] = [];
    const requests: string[] = [];
    const stream = createStAiTransport(() => ({}), {
      log: (entry) => logs.push(entry),
      fetchImpl: async () => {
        if (status === "abort") {
          controller.abort(new Error("private-cancellation"));
          throw controller.signal.reason;
        }
        return new Response(
          status === 200 ? wire.replace("Hi", "private-answer") : "private-error",
          {
            status,
          },
        );
      },
    }).createStream(
      { id: "poker", baseUrl: "https://example.com", apiKey: "private-key", customHeaders: {} },
      {
        app: "poker",
        operation: "锄大地",
        seat: 2,
        onRequest: (id) => requests.push(id),
      },
    );
    const context = normalizeContext({
      messages: [{ role: "user", content: "private-hand", timestamp: 0 }],
    });
    const reply = await (await stream(model, context, { signal: controller.signal })).result();
    assert.equal(requests.length, 1);
    assert.deepEqual(
      logs.map((entry) => entry.event),
      status === "abort"
        ? ["request", "aborted"]
        : ["request", "response", status === 200 ? "complete" : "error"],
    );
    assert.ok(logs.every((entry) => entry.requestId === requests[0] && entry.seat === 2));
    assert.match(JSON.stringify(logs[0]), /private-hand/);
    assert.deepEqual(logs.at(-1)?.output, reply);
    if (status === "abort") {
      assert.equal(reply.stopReason, "aborted");
    } else if (status === 400) {
      assert.match(reply.errorMessage!, /private-error/);
      assert.doesNotMatch(reply.errorMessage!, /控制台/);
    } else {
      assert.match(JSON.stringify(reply.content), /private-answer/);
    }
  }
});

test("request logs retain partial Pi output on protocol failure", async () => {
  const logs: Readonly<Record<string, unknown>>[] = [];
  const connection = {
    id: "test-connection",
    baseUrl: "https://example.com/v1",
    apiKey: "private-key",
    customHeaders: { "X-Private": "private-header" },
  };
  const stream = createStAiTransport(() => ({}), {
    log: (entry) => logs.push(entry),
    fetchImpl: async () =>
      new Response(
        'data: {"choices":[{"delta":{"tool_calls":{},"reasoning_content":"private-thought","content":"private-reply"}}]}\n\n',
      ),
  }).createStream(connection, { operation: "日记生成", app: "diary" });
  const result = await (
    await stream(
      model,
      normalizeContext({ messages: [{ role: "user", content: "private-prompt", timestamp: 0 }] }),
      { maxTokens: 10240 },
    )
  ).result();
  assert.equal(result.stopReason, "error");
  assert.match(result.errorMessage!, /tool_calls/);
  assert.deepEqual(
    logs.map((entry) => entry.event),
    ["request", "response", "error"],
  );
  assert.equal(logs[0]!.operation, "日记生成");
  assert.equal(logs[0]!.app, "diary");
  assert.equal(logs[0]!.maxTokens, 10240);
  assert.equal(logs[1]!.status, 200);
  assert.equal(logs[0]!.requestId, logs[2]!.requestId);
  assert.deepEqual(logs[2]!.output, result);
  const serialized = JSON.stringify(logs);
  for (const secret of ["private-key", "private-header"]) {
    assert.ok(!serialized.includes(secret));
  }
  assert.ok(serialized.includes("private-prompt"));
  assert.ok(serialized.includes("private-reply"));
  assert.ok(serialized.includes("private-thought"));
});

test("completed request logs share an id and report output size and finish reason", async () => {
  const logs: Readonly<Record<string, unknown>>[] = [];
  const stream = createStAiTransport(() => ({}), {
    log: (entry) => logs.push(entry),
    fetchImpl: async () => new Response(wire),
  }).createStream(
    { id: "test-connection", baseUrl: "https://example.com", apiKey: "", customHeaders: {} },
    { operation: "连接测试", app: "settings" },
  );
  const result = await (await stream(model, normalizeContext({ messages: [] }))).result();
  assert.equal(result.stopReason, "stop");
  assert.deepEqual(
    logs.map((entry) => entry.event),
    ["request", "response", "complete"],
  );
  assert.equal(new Set(logs.map((entry) => entry.requestId)).size, 1);
  assert.equal(logs[2]!.textCharacters, 2);
  assert.equal(logs[2]!.stopReason, "stop");
});
test("transport binds credentials at creation and isolates simultaneous streams and application parameters", async () => {
  const requests: Record<string, unknown>[] = [];
  const transport = createStAiTransport(() => ({}), {
    fetchImpl: async (_, options) => {
      requests.push(JSON.parse(options!.body as string));
      return new Response(wire);
    },
  });
  const connection = {
    id: "test-connection",
    baseUrl: "https://example.com/v1",
    apiKey: "original",
    sessionMode: "custom" as const,
    sessionHeader: "X-Session",
    customHeaders: { "X-Account": "first" },
  };
  const stream = transport.createStream(connection);
  connection.apiKey = "edited";
  connection.sessionHeader = "X-Edited";
  connection.customHeaders["X-Account"] = "edited";
  const [first, second] = await Promise.all([
    Promise.resolve(
      stream(
        model,
        normalizeContext({ messages: [{ role: "user", content: "A", timestamp: 0 }] }),
        { maxTokens: 23, temperature: 0.4, sessionId: "a" },
      ),
    ).then((value) => value.result()),
    Promise.resolve(
      stream(
        { ...model, id: "other" },
        normalizeContext({ messages: [{ role: "user", content: "B", timestamp: 0 }] }),
        { maxTokens: 5, sessionId: "b" },
      ),
    ).then((value) => value.result()),
  ]);
  assert.equal(first.model, "application-model");
  assert.equal(second.model, "other");
  assert.deepEqual(
    requests.map((value) => value.max_tokens),
    [23, 5],
  );
  assert.equal(requests[0]!.temperature, 0.4);
  assert.deepEqual(JSON.parse(requests[0]!.custom_include_headers as string), {
    Authorization: "Bearer original",
    "X-Account": "first",
    "X-Session": "a",
  });
  assert.equal(JSON.parse(requests[1]!.custom_include_headers as string)["X-Session"], "b");
});
test("tools and reasoning options reach the ST protocol without application restrictions", async () => {
  let requests = 0;
  const stream = createStAiTransport(() => ({}), {
    fetchImpl: async () => {
      requests++;
      return new Response(wire);
    },
  }).createStream({
    id: "test-connection",
    baseUrl: "https://example.com",
    apiKey: "",
    customHeaders: {},
  });
  const toolRun = await stream(
    model,
    normalizeContext({
      messages: [],
      tools: [
        { name: "unsupported", description: "", parameters: { type: "object", properties: {} } },
      ],
    }),
  );
  assert.equal((await toolRun.result()).stopReason, "stop");
  const reasoningRun = await stream(model, normalizeContext({ messages: [] }), {
    reasoning: "low",
  });
  assert.equal((await reasoningRun.result()).stopReason, "stop");
  assert.equal(requests, 2);
});

test("transport sends explicit authentication and custom Authorization overrides case-insensitively", async () => {
  for (const [apiKey, customHeaders, expected] of [
    ["", {}, { Authorization: "" }],
    ["phone-key", {}, { Authorization: "Bearer phone-key" }],
    [
      "phone-key",
      { authorization: "", "X-Tag": " raw value " },
      { Authorization: "", "X-Tag": " raw value " },
    ],
    ["phone-key", { aUtHoRiZaTiOn: "Custom private" }, { Authorization: "Custom private" }],
  ] as const) {
    const transport = createStAiTransport(() => ({}), {
      fetchImpl: async (_, options) => {
        const body = JSON.parse(options!.body as string);
        assert.deepEqual(JSON.parse(body.custom_include_headers), expected);
        return new Response(wire);
      },
    });
    const stream = await transport.createStream({
      id: "test-connection",
      baseUrl: "https://example.com",
      apiKey,
      customHeaders,
    })(model, normalizeContext({ messages: [] }));
    assert.equal((await stream.result()).stopReason, "stop");
  }
});

test("transport propagates caller cancellation and timeout to pending reads", async () => {
  for (const timeout of [false, true]) {
    let canceled = false;
    let responseStarted!: () => void;
    const started = new Promise<void>((accept) => {
      responseStarted = accept;
    });
    const streamFn = createStAiTransport(() => ({}), {
      fetchImpl: async () => {
        responseStarted();
        return new Response(
          new ReadableStream<Uint8Array>({
            cancel() {
              canceled = true;
            },
          }),
        );
      },
    }).createStream({
      id: "test-connection",
      baseUrl: "https://example.com",
      apiKey: "",
      customHeaders: {},
    });
    const controller = new AbortController();
    // Keep the Node test process alive while the platform's timeout signal waits.
    const keepAlive = setTimeout(() => {}, 1000);
    try {
      const stream = await streamFn(model, normalizeContext({ messages: [] }), {
        signal: timeout ? AbortSignal.timeout(15) : controller.signal,
      });
      await started;
      if (!timeout) {
        controller.abort();
      }
      const result = await stream.result();
      assert.equal(result.stopReason, "aborted");

      assert.equal(canceled, true);
    } finally {
      clearTimeout(keepAlive);
    }
  }
});

test("日志回调抛错不影响 Pi 交付结果", async (t) => {
  const report = t.mock.method(console, "error", () => {});
  const stream = createStAiTransport(() => ({}), {
    fetchImpl: async () => new Response(wire),
    log() {
      throw new Error("日志不可用");
    },
  }).createStream({ id: "test", baseUrl: "https://example.com", apiKey: "", customHeaders: {} });
  const reply = await (await stream(model, normalizeContext({ messages: [] }))).result();
  assert.equal(reply.stopReason, "stop");
  assert.equal(report.mock.callCount(), 3);
});

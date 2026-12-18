import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { Agent, type AgentTool } from "@earendil-works/pi-agent-core";
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";
import { Type } from "typebox";
import { AgentActivity } from "../../core/ai/agent-activity.ts";
import { createCompletionModel, runAgent } from "../../core/ai/agent-run.ts";
import { createStAiTransport } from "./ai-transport.ts";

const model = createCompletionModel("test");
const connection = {
  id: "fixture",
  name: "游戏",
  baseUrl: "https://example.com",
  apiKey: "probeAPIKey",
  customHeaders: { "X-Key": "probeHeader" },
};
const requests = { connection, requestLimit: null, maxTokens: 32768, retries: 3, retrySeconds: 0 };
function call(name: string, index = 0, args = "{}") {
  return { id: name, index, type: "function", function: { name, arguments: args } };
}
function frame(delta: unknown, finish_reason: string | null) {
  return "data: " + JSON.stringify({ choices: [{ delta, finish_reason }] }) + "\n\n";
}
function response(delta: unknown, reason = "tool_calls") {
  return new Response(frame(delta, reason) + "data: [DONE]\n\n");
}
function fixture(responses: Response[], tools: AgentTool[] = []) {
  const bodies: string[] = [];
  const ids: string[] = [];
  const activity = new AgentActivity();
  const signal = new AbortController().signal;
  const transport = createStAiTransport(() => ({}), {
    async fetchImpl(_, init) {
      bodies.push(String(init?.body));
      return responses.shift()!;
    },
    log(entry) {
      ids.push(String(entry.requestId));
    },
  });
  const agent = new Agent({
    initialState: { model, tools },
    streamFn: transport.createStream(connection, {
      app: "games",
      operation: "test",
      toolChoice: "auto",
    }),
  });
  activity.start("开局", signal);
  return { agent, activity, bodies, ids, signal };
}

function tool(name: string, execute: () => Promise<string>): AgentTool {
  return {
    name,
    label: name,
    description: name,
    parameters: Type.Object({}),
    async execute() {
      return { content: [{ type: "text", text: await execute() }], details: undefined };
    },
  };
}

test("部分输出中断、正文和参数截断均只重发当前请求，工具结果和重试次数按请求保留", async () => {
  const actions: string[] = [];
  const { agent, activity, signal, bodies } = fixture(
    [
      response({ tool_calls: [call("say")], reasoning_content: "已完成思考" }),
      new Response(frame({ content: "半截正文" }, null)),
      response({ content: "截断", reasoning_content: "丢弃思考" }, "length"),
      new Response("busy", { status: 503 }),
      response({ tool_calls: [call("lookup")] }),
      response({ tool_calls: [call("guess", 0, '{"text":"bad')] }, "length"),
      response({ content: "结束" }, "stop"),
    ],
    ["say", "lookup", "guess"].map((name) =>
      tool(name, async () => {
        actions.push(name);
        return "执行了" + name;
      }),
    ),
  );
  const { reply } = await runAgent(agent, "开始", {
    signal,
    activity,
    requests: { ...requests, requestLimit: 3 },
  });
  assert.equal(reply?.stopReason, "stop");
  assert.deepEqual(actions, ["say", "lookup"]);
  assert.equal(bodies.length, 7);
  assert.equal(new Set(bodies.slice(1, 5)).size, 1);
  assert.equal(bodies[5], bodies[6]);
  assert.equal(JSON.parse(bodies[6]!).max_tokens, 32768);
  assert.doesNotMatch(bodies[6]!, /半截正文|截断|丢弃思考|bad/);
  assert.match(bodies[6]!, /执行了lookup/);
  assert.match(bodies[6]!, /已完成思考/);
  const steps = activity.getSnapshot()[0]!.steps.filter((s) => s.kind === "request");
  assert.deepEqual(
    steps.map((s) => s.label),
    [
      "模型请求",
      "模型请求",
      "第 1 次重试",
      "第 2 次重试",
      "第 3 次重试",
      "模型请求",
      "第 1 次重试",
    ],
  );
  const block = steps[5]!.content[0];
  assert.equal(block?.type === "toolCall" && block.arguments, '{"text":"bad');
});

test("耗尽重试仍返回原始 503 诊断，调试页隐藏凭据，手动继续不重发玩家消息", async () => {
  const { agent, activity, bodies, ids, signal } = fixture([
    ...Array.from(
      { length: 4 },
      () => new Response("busy probeAPIKey probeHeader", { status: 503 }),
    ),
    response({ content: "已恢复" }, "stop"),
  ]);
  const { reply } = await runAgent(agent, "开始", { signal, activity, requests });
  assert.equal(bodies.length, 4);
  const details = reply?.diagnostics?.at(-1)?.details;
  assert.equal(details?.status, 503);
  assert.equal(details?.requestId, ids.at(-1));
  assert.ok(details?.requestId);
  assert.doesNotMatch(JSON.stringify(activity.getSnapshot()), /probeAPIKey|probeHeader/);
  assert.deepEqual(
    agent.state.messages.map((m) => m.role),
    ["user"],
  );
  await runAgent(agent, undefined, { signal, activity, requests });
  assert.equal(bodies.length, 5);
  assert.equal(new Set(bodies).size, 1);
});

test("Pi 原生 length 附带的未执行工具结果随截断回复一起移除", async () => {
  const { agent, signal } = fixture([]);
  agent.streamFunction = () => {
    const stream = createAssistantMessageEventStream();
    stream.end({
      role: "assistant",
      api: model.api,
      provider: model.provider,
      model: model.id,
      timestamp: 0,
      usage: {
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        totalTokens: 0,
        cost: { ...model.cost, total: 0 },
      },
      stopReason: "length",
      content: [{ type: "toolCall", name: "guess", id: "g", arguments: {} }],
    });
    return stream;
  };
  const { reply } = await runAgent(agent, "开始", {
    signal,
    requests: { ...requests, retries: 0 },
  });
  assert.equal(reply?.stopReason, "length");
  assert.deepEqual(
    agent.state.messages.map((m) => m.role),
    ["user"],
  );
});

test("并行工具按调用 ID 记录逆序结果，运行等待异步的 agent_end 订阅完成", async () => {
  const gate = Promise.withResolvers<string>();
  const { agent, signal, activity } = fixture(
    [response({ tool_calls: [call("A"), call("B", 1)] }), response({ content: "好了" }, "stop")],
    [tool("A", () => gate.promise), tool("B", async () => "结果 B")],
  );
  let done = false;
  await runAgent(agent, "开始", {
    signal,
    activity,
    requests,
    async onEvent(event) {
      if (event.type === "tool_execution_end" && event.toolName === "B") {
        gate.resolve("结果 A");
      }
      if (event.type === "agent_end") {
        await setImmediate();
        done = true;
      }
    },
  });
  assert.equal(done, true);
  assert.deepEqual(
    activity
      .getSnapshot()[0]!
      .steps.filter((s) => s.kind === "tool")
      .map((s) => [s.name, s.status, s.output]),
    [
      ["A", "completed", "结果 A"],
      ["B", "completed", "结果 B"],
    ],
  );
});

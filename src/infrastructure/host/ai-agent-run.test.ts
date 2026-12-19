import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { Agent, type AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "typebox";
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
  return { agent, bodies, ids, signal };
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

test("旧调用方收到 503 诊断，不在运行函数中重试或改写消息", async () => {
  const { agent, signal, bodies, ids } = fixture([new Response("busy", { status: 503 })]);
  const { reply } = await runAgent(agent, "开始", { signal });
  assert.equal(bodies.length, 1);
  assert.equal(reply?.stopReason, "error");
  assert.equal(reply?.diagnostics?.at(-1)?.details?.requestId, ids.at(-1));
  assert.equal(agent.state.messages.at(-1), reply);
});

test("并行工具按完成顺序转发事件，运行等待异步的 agent_end 订阅完成", async () => {
  const gate = Promise.withResolvers<string>();
  const { agent, signal } = fixture(
    [response({ tool_calls: [call("A"), call("B", 1)] }), response({ content: "好了" }, "stop")],
    [tool("A", () => gate.promise), tool("B", async () => "结果 B")],
  );
  const completed: string[] = [];
  let done = false;
  await runAgent(agent, "开始", {
    signal,
    async onEvent(event) {
      if (event.type === "tool_execution_end") {
        completed.push(event.toolName);
        if (event.toolName === "B") {
          gate.resolve("结果 A");
        }
      }
      if (event.type === "agent_end") {
        await setImmediate();
        done = true;
      }
    },
  });
  assert.equal(done, true);
  assert.deepEqual(completed, ["B", "A"]);
});

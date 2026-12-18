import { Agent } from "@earendil-works/pi-agent-core";
import { createCompletionModel, runAgent } from "../../core/ai/agent-run.ts";
import type { AiTransport } from "../../core/ai/public.ts";
import type { ModelConnectionsReader } from "../settings/public.ts";
export interface GameAgentDependencies {
  transport: AiTransport;
  connections: ModelConnectionsReader;
}

/** 一次模型调用生成整段动作，规则校验完成后才交由会话执行。 */
export async function requestGameActions(
  deps: GameAgentDependencies,
  request: { operation: string; instructions: string; prompt: string },
  signal: AbortSignal,
) {
  const id = deps.connections.getSnapshot().defaultModelConnectionId;
  if (!id) {
    throw new Error("请在手机设置中选择默认模型连接，再重试");
  }
  const connection = deps.connections.getConnection(id);
  const stream = deps.transport.createStream(connection, {
    app: "games",
    operation: request.operation,
  });
  const agent = new Agent({
    initialState: {
      model: createCompletionModel(connection.model),
      tools: [],
      systemPrompt: request.instructions,
    },
    streamFn: (model, context, options) =>
      stream(model, context, { signal: options?.signal, maxTokens: 4096 }),
  });
  const { reply, timedOut } = await runAgent(agent, request.prompt, {
    signal,
    timeoutMs: 90000,
    onEvent(event) {
      if (
        event.type === "message_end" &&
        event.message.role === "assistant" &&
        event.message.content.some((c) => c.type === "toolCall")
      ) {
        agent.abort();
      }
    },
  });
  signal.throwIfAborted();
  if (timedOut) {
    throw new Error("等待角色回应超时，请重试");
  }
  if (reply?.role !== "assistant" || reply.stopReason !== "stop") {
    throw new Error(
      (reply?.role === "assistant" && reply.errorMessage) || "模型未完成本轮行动，请重试",
    );
  }
  return reply.content.flatMap((c) => (c.type === "text" ? [c.text] : [])).join("");
}

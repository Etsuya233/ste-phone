import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type { AiConnection, StreamFn } from "./public.ts";
import type { AgentActivity } from "./agent-activity.ts";
import { delay } from "./delay.ts";

export interface AgentRequestOptions {
  requestLimit: number | null;
  maxTokens: number | null;
  retries: number;
  retrySeconds: number;
}
// 这里统一重发整次请求，关闭传输层的临时故障重试。只有完整结果才交给 Pi 执行工具。
export function agentStream(
  send: StreamFn,
  connection: AiConnection & { name: string },
  options: AgentRequestOptions,
  signal: AbortSignal,
  activity?: AgentActivity,
): StreamFn {
  let requests = 0;
  const { requestLimit, maxTokens, retries, retrySeconds } = options;
  return async (model, context) => {
    signal.throwIfAborted();
    if (requestLimit !== null && requests >= requestLimit) {
      throw new Error("本轮模型请求达到上限");
    }
    requests++;
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted();
      activity?.request(connection.name, model.id, context, maxTokens, attempt);
      let reply: AssistantMessage | undefined;
      const rawArguments: string[] = [];
      try {
        const stream = await send(model, context, {
          signal,
          maxRetries: 0,
          maxTokens: maxTokens ?? undefined,
        });
        for await (const event of stream) {
          signal.throwIfAborted();
          if (event.type === "toolcall_delta") {
            const index = event.contentIndex;
            rawArguments[index] = (rawArguments[index] ?? "") + event.delta;
          } else if (event.type === "thinking_delta" || event.type === "text_delta") {
            activity?.partial(event.partial);
          }
        }
        reply = await stream.result();
        signal.throwIfAborted();
        const reason = reply.stopReason;
        if (reason !== "stop" && reason !== "toolUse") {
          throw new Error(reply.errorMessage || "finish_reason: " + reason);
        }
        activity?.response(reply);
        const accepted = createAssistantMessageEventStream();
        accepted.push({ type: "done", reason, message: reply });
        accepted.end();
        return accepted;
      } catch (error) {
        signal.throwIfAborted();
        let message = error instanceof Error ? error.message : String(error);
        for (const secret of [connection.apiKey, ...Object.values(connection.customHeaders)]) {
          if (secret) {
            message = message.replaceAll(secret, "***");
          }
        }
        activity?.response(reply, message, rawArguments);
        if (attempt >= retries) {
          throw new Error(message, { cause: error });
        }
        await delay(retrySeconds, signal);
      }
    }
  };
}

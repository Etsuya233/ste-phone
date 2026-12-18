import {
  createAssistantMessageEventStream,
  type AssistantMessage,
  type AssistantMessageEventStream,
} from "@earendil-works/pi-ai";
import type { AiConnection, AiOperation, AiTransport, StreamFn } from "./public.ts";
import type { AgentActivity } from "./agent-activity.ts";
import { delay } from "./delay.ts";

export interface AgentRequestOptions {
  requestLimit: number | null;
  maxTokens: number | null;
  retries: number;
  retrySeconds: number;
}

interface AgentStreamOptions extends AiOperation {
  transport: AiTransport;
  connection: AiConnection & { name: string };
  options: AgentRequestOptions;
  activity?: AgentActivity;
}

/** 整次重试时关闭传输层重试。每次尝试单独记录，只将完整回复交给 Pi 执行工具。 */
export function createAgentStream(config: AgentStreamOptions): StreamFn {
  const { transport, connection, options, activity, ...operation } = config;
  const send = transport.createStream(connection, operation);
  let requests = 0;
  const { requestLimit, maxTokens, retries, retrySeconds } = options;
  return async (model, context, request) => {
    const signal = request?.signal ?? new AbortController().signal;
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
          ...request,
          signal,
          maxRetries: 0,
          maxTokens: maxTokens ?? undefined,
        });
        reply = await readResponse(stream, signal, rawArguments, activity);
        signal.throwIfAborted();
        const reason = reply.stopReason;
        if (reason !== "stop" && reason !== "toolUse") {
          throw new Error(reply.errorMessage || "finish_reason: " + reason);
        }
        activity?.response(reply);
        const accepted = createAssistantMessageEventStream();
        accepted.push({ type: "start", partial: reply });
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

// Pi 可能修复不完整的 JSON，调试记录还需要保留模型实际返回的参数片段。
async function readResponse(
  stream: AssistantMessageEventStream,
  signal: AbortSignal,
  rawArguments: string[],
  activity?: AgentActivity,
) {
  for await (const event of stream) {
    signal.throwIfAborted();
    if (event.type === "toolcall_delta") {
      const index = event.contentIndex;
      rawArguments[index] = (rawArguments[index] ?? "") + event.delta;
    } else if (event.type === "thinking_delta" || event.type === "text_delta") {
      activity?.partial(event.partial);
    }
  }
  return stream.result();
}

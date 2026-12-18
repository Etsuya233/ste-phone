import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type { StreamFn } from "../../core/ai/public.ts";
import type { GameAgentOptions, ModelConnectionSnapshot } from "../settings/public.ts";
import type { GameActivity } from "./agent-activity.ts";
import { delay } from "./session.ts";

// 同一次决策使用固定的请求设置。每次重发仍对应同一条 Pi 消息，只有完整结果进入工具循环。
export function gameStream(
  send: StreamFn,
  connection: ModelConnectionSnapshot,
  options: GameAgentOptions,
  activity: GameActivity,
  signal: AbortSignal,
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
      activity.request(connection.name, model.id, context, maxTokens, attempt);
      let reply: AssistantMessage | undefined;
      const rawArguments: string[] = [];
      try {
        const stream = await send(model, context, { signal, maxTokens: maxTokens ?? undefined });
        for await (const event of stream) {
          signal.throwIfAborted();
          if (event.type === "toolcall_delta") {
            const index = event.contentIndex;
            rawArguments[index] = (rawArguments[index] ?? "") + event.delta;
          } else if (event.type === "thinking_delta" || event.type === "text_delta") {
            activity.partial(event.partial);
          }
        }
        reply = await stream.result();
        signal.throwIfAborted();
        const reason = reply.stopReason;
        if (reason !== "stop" && reason !== "toolUse") {
          throw new Error(reply.errorMessage || "finish_reason: " + reason);
        }
        activity.response(reply);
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
        activity.response(reply, message, rawArguments);
        if (attempt >= retries) {
          throw new Error(message, { cause: error });
        }
        await delay(retrySeconds, signal);
      }
    }
  };
}

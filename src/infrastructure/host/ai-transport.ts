import { stream } from "@earendil-works/pi-ai/api/openai-completions";
import { requestLog, type AiLog } from "../../core/ai/logging.ts";
import type { AiTransport } from "../../core/ai/public.ts";
import {
  bindUpstreamSession,
  upstreamModel,
  stPayload,
  checkTauriTavernError,
} from "./st-chat-request.ts";

const endpoint = "/api/backends/chat-completions/generate";

export function createStAiTransport(
  getRequestHeaders: () => Record<string, string>,
  options: { fetchImpl?: typeof fetch; log?: AiLog } = {},
): AiTransport {
  const send = options.fetchImpl ?? fetch;
  const log = options.log ?? ((entry) => console.info("[STE Phone AI]", entry));
  return {
    createStream(connection, operation) {
      const { baseUrl } = connection;
      const upstreamSession = bindUpstreamSession(connection);
      return (model, context, params) => {
        const { custom_include_headers, promptCacheKey } = upstreamSession(params?.sessionId);
        const { record, finish } = requestLog(operation, log);
        let proxyError: Response | undefined;
        // streamSimple 会为未知容量的模型补上 1 token 上限。直接调用 Pi provider 保留未指定的预算。
        const events = stream(upstreamModel(model, baseUrl), context, {
          apiKey: "sillytavern",
          // 只在 ST Custom 的上游参数中注入会话，避免 Pi 同时改写消息或添加额外字段。
          cacheRetention: "none",
          signal: params?.signal,
          maxRetries: params?.maxRetries,
          maxTokens: params?.maxTokens,
          temperature: params?.temperature,
          onPayload: (body) =>
            stPayload(body as Record<string, unknown>, baseUrl, params?.reasoning, promptCacheKey),
          onResponse: async () => {
            // 由 Pi 收到响应后再抛出，避免 SDK 将宿主业务错误作为网络故障重发。
            if (proxyError !== undefined) {
              throw new Error(await proxyError.text());
            }
          },
          onProviderStreamEvent: checkTauriTavernError,
          fetch: async (_, init) => {
            const input = JSON.parse(init!.body as string);
            record("request", {
              endpoint,
              baseUrl,
              model: model.id,
              maxTokens: params?.maxTokens,
              input,
            });
            const response = await send(endpoint, {
              method: "POST",
              headers: getRequestHeaders(),
              signal: init?.signal,
              body: JSON.stringify({ ...input, custom_include_headers }),
            });
            const contentType = response.headers.get("content-type");
            record("response", { status: response.status, contentType });
            // ST 有时用 HTTP 200 和 JSON 错误体结束流式请求。正常流可能没有 Content-Type。
            if (response.ok && contentType?.includes("application/json")) {
              proxyError = response;
              return response;
            }
            // SDK 收到响应头后会解除 fetch 信号绑定。继续让应用取消正在等待的流读取。
            if (response.ok && response.body && params?.signal) {
              return new Response(
                response.body.pipeThrough(new TransformStream(), { signal: params.signal }),
                { headers: response.headers, status: response.status },
              );
            }
            return response;
          },
        });
        void events.result().then(finish);
        return events;
      };
    },
  };
}

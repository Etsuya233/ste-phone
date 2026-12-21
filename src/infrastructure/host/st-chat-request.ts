import type { AiConnection } from "../../core/ai/public.ts";
import type { Api, Model, SimpleStreamOptions } from "@earendil-works/pi-ai";
type JsonObject = Record<string, unknown>;

/** 显式空鉴权隔离 ST 的默认密钥，自定义 Authorization 优先。 */
export function stAuthorization({ apiKey, customHeaders }: AiConnection) {
  const headers: Record<string, string> = { Authorization: apiKey ? "Bearer " + apiKey : "" };
  for (const [name, value] of Object.entries(customHeaders)) {
    headers[name.toLowerCase() === "authorization" ? "Authorization" : name] = value;
  }
  return JSON.stringify(headers);
}

export function upstreamModel(model: Model<Api>, url: string): Model<"openai-completions"> {
  if (model.api !== "openai-completions") {
    throw new Error("模型传输仅支持 OpenAI Chat Completions");
  }
  const baseUrl = new URL(url);
  const completionTokens =
    baseUrl.hostname === "api.openai.com" && /^(?:o[1-9]|gpt-5(?:\.\d+)?)(?:-|$)/.test(model.id);
  return {
    ...model,
    api: "openai-completions",
    baseUrl: baseUrl.href,
    compat: {
      supportsStore: false,
      supportsUsageInStreaming: false,
      supportsStrictMode: false,
      maxTokensField: completionTokens ? "max_completion_tokens" : "max_tokens",
    },
  };
}

export function stPayload(
  params: JsonObject,
  baseUrl: string,
  reasoning?: SimpleStreamOptions["reasoning"],
) {
  // ST 的纯文本消息沿用字符串格式，保留 Pi 生成的多模态消息。
  const messages = (params.messages as JsonObject[]).map((message) => {
    if (
      message.role === "user" &&
      Array.isArray(message.content) &&
      message.content.every((part) => part.type === "text")
    ) {
      return { ...message, content: message.content.map((part) => part.text).join("\n") };
    }
    return message;
  });
  return {
    ...params,
    messages,
    type: "normal",
    chat_completion_source: "custom",
    custom_url: baseUrl,
    include_reasoning: true,
    ...(Array.isArray(params.tools) && params.tools.length ? { tool_choice: "auto" } : {}),
    ...(reasoning
      ? {
          reasoning_effort: reasoning,
          custom_include_body: JSON.stringify({ reasoning_effort: reasoning }),
        }
      : {}),
  };
}

/** TauriTavern 把代理错误编码为正文，必须在 Pi 发布 text_delta 之前识别。 */
export function checkTauriTavernError(event: unknown) {
  const chunk = event as { id?: string; choices?: { delta?: { content?: string } }[] };
  if (chunk.id?.startsWith("tauritavern-error-chunk-")) {
    throw new Error(chunk.choices?.[0]?.delta?.content ?? "TauriTavern API 请求失败");
  }
}

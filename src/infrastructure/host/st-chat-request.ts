import {
  getCurrentTools,
  type Api,
  type TranscriptContext,
  type Model,
  type SimpleStreamOptions,
} from "@earendil-works/pi-ai";
import type { AiConnection } from "../../core/ai/public.ts";

const endpoint = "/api/backends/chat-completions/generate";
type JsonObject = Record<string, unknown>;
type RecordEvent = (event: string, details: Readonly<JsonObject>) => void;

export interface RequestState {
  failure?: unknown;
  stage: "prepare" | "request" | "response" | "stream";
  input?: JsonObject;
  status?: number;
  responseBody?: string;
}

export function upstreamModel(
  model: Model<Api>,
  connection: AiConnection,
): Model<"openai-completions"> {
  if (model.api !== "openai-completions") {
    throw new Error("模型传输仅支持 OpenAI Chat Completions");
  }
  const baseUrl = new URL(connection.baseUrl);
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
  connection: AiConnection,
  options?: SimpleStreamOptions,
  toolChoice: "auto" | "required" = "auto",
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
    custom_url: connection.baseUrl,
    include_reasoning: true,
    ...(Array.isArray(params.tools) && params.tools.length ? { tool_choice: toolChoice } : {}),
    ...(options?.reasoning
      ? {
          reasoning_effort: options.reasoning,
          custom_include_body: JSON.stringify({ reasoning_effort: options.reasoning }),
        }
      : {}),
  };
}

export interface StRequest {
  toolChoice?: "auto" | "required";
  model: Model<"openai-completions">;
  context: TranscriptContext;
  options?: SimpleStreamOptions;
  connection: AiConnection;
  send: typeof fetch;
  headers: () => Record<string, string>;
  signal: AbortSignal;
  record: RecordEvent;
}

export async function sendRequest(
  request: StRequest,
  state: RequestState,
  body: RequestInit["body"],
) {
  const { signal, connection, record, model, options, context, send } = request;
  signal.throwIfAborted();
  // 只在 ST 边界注入鉴权，日志中的 input 与实际请求共用同一份序列化结果。
  const input = JSON.parse(body as string) as JsonObject & { messages: JsonObject[] };
  state.input = input;
  state.stage = "request";
  delete state.failure;
  delete state.status;
  delete state.responseBody;
  record("request", {
    endpoint,
    baseUrl: connection.baseUrl,
    model: model.id,
    maxTokens: options?.maxTokens,
    temperature: options?.temperature,
    stream: true,
    messages: input.messages.map((m: JsonObject) => ({
      role: m.role,
      characters: typeof m.content === "string" ? m.content.length : undefined,
    })),
    tools: getCurrentTools(context.messages).map((t) => t.name),
    customHeaderNames: Object.keys(connection.customHeaders),
    input,
  });
  let response: Response;
  try {
    response = await send(endpoint, {
      method: "POST",
      headers: request.headers(),
      signal,
      body: JSON.stringify({
        ...input,
        custom_include_headers: JSON.stringify({
          Authorization: connection.apiKey ? "Bearer " + connection.apiKey : "",
          ...connection.customHeaders,
        }),
      }),
    });
  } catch (error) {
    state.failure = error;
    throw error;
  }
  return forwardResponse(response, state, record, signal);
}

async function forwardResponse(
  response: Response,
  state: RequestState,
  record: RecordEvent,
  signal: AbortSignal,
) {
  state.stage = "response";
  state.status = response.status;
  record("response", {
    status: response.status,
    contentType: response.headers.get("content-type"),
  });
  if (!response.ok) {
    state.responseBody = await response.text();
    state.failure = new Error(
      `模型请求失败（HTTP ${response.status} ${response.statusText}）：${state.responseBody}`,
      {
        cause: {
          status: response.status,
          statusText: response.statusText,
          body: state.responseBody,
          headers: Object.fromEntries(response.headers),
        },
      },
    );
    // 将 HTTP 状态交给 Pi 判断是否重试。额度耗尽时禁止再次请求。
    const headers = new Headers(response.headers);
    if (
      response.status === 429 &&
      /insufficient_quota|额度不足|余额不足|"quota_error"\s*:\s*true/i.test(state.responseBody)
    ) {
      headers.set("x-should-retry", "false");
    }
    return new Response(state.responseBody, { status: response.status, headers });
  }
  state.stage = "stream";
  // 取消时也中断正在等待数据的读取，字节流原样交给 Pi。
  return new Response(response.body?.pipeThrough(new TransformStream(), { signal }), {
    headers: response.headers,
  });
}

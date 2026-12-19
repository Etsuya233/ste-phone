import {
  createAssistantMessageEventStream,
  createAssistantMessageDiagnostic,
  formatThrownValue,
  retryAssistantCall,
  type AssistantMessage,
  type JsonObject as DiagnosticDetails,
  type AssistantMessageEventStream,
} from "@earendil-works/pi-ai";
import { stream as streamChatCompletions } from "@earendil-works/pi-ai/api/openai-completions";
import type { AiConnection, AiOperation, AiTransport } from "../../core/ai/public.ts";
import {
  ChatCompletionsExchange,
  prepareContext,
  decorateRequest,
} from "./chat-completions-exchange.ts";
import { observeResponse } from "./openai-stream.ts";
import {
  upstreamModel,
  stPayload,
  sendRequest,
  type StRequest,
  type RequestState,
} from "./st-chat-request.ts";

let requestSequence = 0;
type JsonObject = Record<string, unknown>;
interface Request extends StRequest {
  stream: AssistantMessageEventStream;
  metadataOnly?: boolean;
}

async function runAttempt(request: Request, state: RequestState) {
  const { connection, options, signal, stream } = request;
  signal.throwIfAborted();
  if (options?.apiKey !== undefined || options?.headers !== undefined) {
    throw new Error("请通过连接快照提供模型鉴权和请求头");
  }
  const model = upstreamModel(request.model, connection);
  const context = prepareContext(request.context);
  const exchange = new ChatCompletionsExchange(connection);
  const events = streamChatCompletions(model, context, {
    // SDK 要求非空密钥。所有请求由下方的 fetch 转到 ST，不转发 SDK 的请求头。
    apiKey: "sillytavern",
    cacheRetention: "none",
    maxRetries: 0,
    maxTokens: options?.maxTokens,
    temperature: options?.temperature,
    signal,
    onPayload(payload) {
      const params = payload as JsonObject;
      decorateRequest(context, params, model, connection);
      return stPayload(params, connection, options, request.toolChoice);
    },
    async fetch(_, init) {
      try {
        const response = await sendRequest(request, state, init?.body);
        // 请求返回到读取首个 SSE 分片之间也可能发生取消。
        if (signal.aborted) {
          await response.body?.cancel(signal.reason);
          signal.throwIfAborted();
        }
        return observeResponse(response, signal, exchange, state);
      } catch (error) {
        state.failure = error;
        throw error;
      }
    },
  });
  for await (const event of events) {
    if (event.type === "error") {
      return event.error;
    }
    if (event.type === "done") {
      try {
        return exchange.finish(event.message);
      } catch (error) {
        state.failure = error;
        return event.message;
      }
    }
    if (event.type !== "start") {
      stream.push(event);
    }
  }
  throw new Error("模型响应流意外中断");
}

// 应用显式启用重试时，只允许重发尚未产生内容的请求。避免将部分输出拼入下一次响应或再次执行工具。
function retryReason(state: RequestState): string | undefined {
  const message = formatThrownValue(state.failure);
  if (/insufficient_quota|额度不足|余额不足|"quota_error"\s*:\s*true/i.test(message)) {
    return;
  }
  if (
    (state.stage === "request" || state.stage === "stream") &&
    state.failure instanceof TypeError
  ) {
    return "Network error: " + message;
  }
  if (state.status === 408) {
    return "Request timeout";
  }
  if (state.status === 429 || (state.status !== undefined && state.status >= 500)) {
    return "Server error " + message;
  }
  if (state.stage === "stream" && message.includes("模型响应流意外中断")) {
    return "Stream ended without finish_reason";
  }
  return;
}

function emptyMessage(model: Request["model"]): AssistantMessage {
  return {
    role: "assistant",
    content: [],
    api: model.api,
    provider: model.provider,
    model: model.id,
    timestamp: Date.now(),
    stopReason: "pending",
    usage: {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 0,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    },
  };
}

async function runRequest(request: Request, requestId: string) {
  const { signal, record, stream } = request;
  let state: RequestState = { stage: "prepare" };
  let output = emptyMessage(request.model);
  stream.push({ type: "start", partial: output });
  let failure: JsonObject | undefined;
  try {
    const maxRetries = request.options?.maxRetries ?? 0;
    const policy = { enabled: maxRetries > 0, maxRetries, baseDelayMs: 500 };
    output = await retryAssistantCall(
      async () => {
        state = { stage: "prepare" };
        output = await runAttempt(request, state);
        signal.throwIfAborted();
        if (state.failure !== undefined) {
          const reason = policy.enabled && !output.content.length && retryReason(state);
          if (!reason) {
            throw state.failure;
          }
          return { ...output, stopReason: "error", errorMessage: reason };
        }
        if (state.cleanupFailure) {
          throw state.cleanupFailure;
        }
        if (output.stopReason === "error" || output.stopReason === "aborted") {
          throw new Error(output.errorMessage);
        }
        return output;
      },
      policy,
      signal,
      {
        onRetryScheduled(attempt, _, delayMs, errorMessage) {
          record("retry", { attempt, delayMs, errorMessage, status: state.status });
        },
      },
    );
    signal.throwIfAborted();
    if (state.failure !== undefined) {
      throw state.failure;
    }
  } catch (error) {
    failure = recordFailure(output, requestId, state, signal, error, request.metadataOnly);
  }
  finishRequest(request, state, output, failure);
}

// Pi 的 details 只接收 JSON。保留不可枚举的原始异常，便于调用方继续追踪 cause。
function requestDiagnostic(type: string, error: unknown, details: DiagnosticDetails = {}) {
  Object.defineProperty(details, "originalError", { value: error });
  return createAssistantMessageDiagnostic(type, error, details);
}

function recordFailure(
  output: AssistantMessage,
  requestId: string,
  state: RequestState,
  signal: AbortSignal,
  error: unknown,
  metadataOnly = false,
) {
  if (state.cleanupFailure && state.cleanupFailure !== error) {
    (output.diagnostics ??= []).push(
      requestDiagnostic("stream_cleanup_error", state.cleanupFailure),
    );
  }
  output.stopReason = signal.aborted ? "aborted" : "error";
  const reason = signal.aborted ? signal.reason : error;
  const prefix = signal.aborted
    ? signal.reason?.name === "TimeoutError"
      ? "模型请求超时："
      : "模型请求已取消："
    : "";
  output.errorMessage = prefix + formatThrownValue(reason);
  const details = {
    requestId,
    stage: state.stage,
    ...(state.status !== undefined && { status: state.status }),
    ...(state.responseBody !== undefined && { responseBody: state.responseBody }),
    ...(state.lastEvent && { streamEvent: state.lastEvent }),
  };
  (output.diagnostics ??= []).push(requestDiagnostic("st_request_error", reason, details));
  const failure = {
    ...details,
    originalError: reason,
    abortReason: signal.reason,
    message: output.errorMessage,
    diagnostics: output.diagnostics,
  };
  output.errorMessage += metadataOnly
    ? `（请求 ${requestId}）`
    : `（请求 ${requestId}，详情见控制台 STE Phone AI 日志）`;
  return failure;
}

function finishRequest(
  request: Request,
  state: RequestState,
  output: AssistantMessage,
  failure?: JsonObject,
) {
  const { stream, record } = request;
  const textCharacters = output.content.reduce(
    (sum, b) => sum + (b.type === "text" ? b.text.length : 0),
    0,
  );
  record(failure ? output.stopReason : "complete", {
    ...failure,
    stopReason: output.stopReason,
    textCharacters,
    streamEvent: state.lastEvent,
    input: state.input,
    ...(request.metadataOnly
      ? { usage: output.usage.totalTokens }
      : {
          output: {
            ...output,
            content: structuredClone(output.content),
            usage: structuredClone(output.usage),
          },
        }),
  });
  if (output.stopReason === "error" || output.stopReason === "aborted") {
    stream.push({ type: "error", reason: output.stopReason, error: output });
  } else {
    stream.push({
      type: "done",
      reason: output.stopReason as "stop" | "length" | "toolUse",
      message: output,
    });
  }
  stream.end();
}

function requestRecorder(
  requestId: string,
  diagnostics: AiOperation | undefined,
  log: (entry: Readonly<JsonObject>) => void,
): StRequest["record"] {
  const startedAt = performance.now();
  return (event, details) => {
    if (event === "request") {
      diagnostics?.onRequest?.(requestId);
    }
    // 在汇入控制台和日志存储前选择字段，错误对象和流片段也可能包含原始手牌。
    const fields = diagnostics?.metadataOnly
      ? {
          seat: diagnostics.seat,
          stage: details.stage,
          status: details.status,
          stopReason: details.stopReason,
          usage: details.usage,
          attempt: details.attempt,
        }
      : details;
    log({
      app: diagnostics?.app,
      requestId,
      operation: diagnostics?.operation ?? "模型请求",
      event,
      elapsedMs: Math.round(performance.now() - startedAt),
      ...fields,
    });
  };
}

export function createStAiTransport(
  getRequestHeaders: () => Record<string, string>,
  options: {
    fetchImpl?: typeof fetch;
    log?: (entry: Readonly<Record<string, unknown>>) => void;
  } = {},
): AiTransport {
  const fetchImpl = options.fetchImpl ?? fetch;
  const log =
    options.log ??
    ((entry: Readonly<Record<string, unknown>>) => console.info("[STE Phone AI]", entry));
  return {
    createStream(input, diagnostics) {
      const connection: AiConnection = {
        ...input,
        customHeaders: Object.fromEntries(
          Object.entries(input.customHeaders).map(([name, value]) => [
            name.toLowerCase() === "authorization" ? "Authorization" : name,
            value,
          ]),
        ),
      };
      return (requestModel, context, options) => {
        const requestId = `phone-ai-${++requestSequence}`;
        const signals = [
          options?.signal,
          options?.timeoutMs === undefined ? undefined : AbortSignal.timeout(options.timeoutMs),
        ].filter((value): value is AbortSignal => value !== undefined);
        const signal = AbortSignal.any(signals);
        const stream = createAssistantMessageEventStream();

        void runRequest(
          {
            model: requestModel,
            metadataOnly: diagnostics?.metadataOnly,
            toolChoice: diagnostics?.toolChoice,
            context,
            options,
            connection,
            signal,
            record: requestRecorder(requestId, diagnostics, log),
            stream,
            send: fetchImpl,
            headers: getRequestHeaders,
          },
          requestId,
        );
        return stream;
      };
    },
  };
}

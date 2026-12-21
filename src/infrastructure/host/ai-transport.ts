import {
  createAssistantMessageEventStream,
  createAssistantMessageDiagnostic,
  formatThrownValue,
  type AssistantMessage,
  type JsonObject as DiagnosticDetails,
  type AssistantMessageEventStream,
} from "@earendil-works/pi-ai";
import { stream as streamChatCompletions } from "@earendil-works/pi-ai/api/openai-completions";
import type { AiConnection, AiOperation, AiTransport } from "../../core/ai/public.ts";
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

async function runRequest(request: Request, requestId: string) {
  const { signal, connection, options, stream } = request;
  const state: RequestState = { stage: "prepare" };
  const events = streamChatCompletions(request.model, request.context, {
    // Pi 的 SDK 要求非空密钥。ST 鉴权只在 sendRequest 中加入。
    apiKey: "sillytavern",
    cacheRetention: "none",
    maxRetries: options?.maxRetries,
    maxTokens: options?.maxTokens,
    temperature: options?.temperature,
    signal,
    onPayload: (params) => stPayload(params as JsonObject, connection, options, request.toolChoice),
    fetch: (_, init) => sendRequest(request, state, init?.body),
  });
  for await (const event of events) {
    if (event.type === "done" || event.type === "error") {
      break;
    }
    stream.push(event);
  }
  // 在 Agent 收到结束事件前完成校验，保留 Pi 生成的消息和已接收的部分内容。
  const output = await events.result();
  let failure: JsonObject | undefined;
  try {
    signal.throwIfAborted();
    if (output.stopReason === "error" || output.stopReason === "aborted") {
      throw state.failure ?? new Error(output.errorMessage);
    }
    // Phone 在工具被截断或 Pi 无法解析参数时结束本次生成，避免自动追加模型请求。
    for (const block of output.content) {
      if (block.type !== "toolCall") {
        continue;
      }
      if (output.stopReason === "length") {
        throw new Error("模型输出达到上限，工具调用未完成");
      }
      if (block.argumentsError) {
        throw new Error("工具 " + block.name + " 参数错误：" + block.argumentsError);
      }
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
        if (options?.apiKey !== undefined || options?.headers !== undefined) {
          throw new Error("请通过连接快照提供模型鉴权和请求头");
        }
        const requestId = `phone-ai-${++requestSequence}`;
        const signals = [
          options?.signal,
          options?.timeoutMs === undefined ? undefined : AbortSignal.timeout(options.timeoutMs),
        ].filter((value): value is AbortSignal => value !== undefined);
        const signal = AbortSignal.any(signals);
        const stream = createAssistantMessageEventStream();

        void runRequest(
          {
            model: upstreamModel(requestModel, connection),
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

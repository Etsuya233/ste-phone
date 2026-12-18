import type { ChatCompletionsExchange } from "./chat-completions-exchange.ts";

export interface StreamEventSummary {
  readonly eventIndex: number;
  readonly payloadCharacters: number;
  readonly fields?: readonly string[];
  readonly choiceCount?: number;
  readonly finishReason?: string | null;
  readonly delta?: Readonly<Record<string, { type: string; length?: number }>>;
}

type JsonObject = Record<string, unknown>;
export interface StreamDiagnostics {
  lastEvent?: StreamEventSummary;
  failure?: unknown;
  cleanupFailure?: unknown;
}

/** 跨字节块保留 SSE 行和事件，流结束时接收末尾没有空行的完整事件。 */
class StEventParser {
  #buffer = "";
  #data: string[] = [];
  #json: boolean | undefined;

  *push(text: string, done: boolean): Generator<string> {
    this.#buffer += text;
    const first = this.#buffer.trimStart()[0];
    if (first !== undefined) {
      this.#json ??= first === "{" || first === "[";
    }
    if (this.#json && done) {
      decodeChunk(this.#buffer);
      throw new Error("模型服务没有返回 SSE 流：" + this.#buffer);
    }
    if (this.#json) {
      return;
    }
    while (this.#buffer.length) {
      const end = this.#buffer.search(/[\r\n]/);
      if (
        !done &&
        (end === -1 || (end === this.#buffer.length - 1 && this.#buffer[end] === "\r"))
      ) {
        break;
      }
      const line = end === -1 ? this.#buffer : this.#buffer.slice(0, end);
      const width = this.#buffer[end] === "\r" && this.#buffer[end + 1] === "\n" ? 2 : 1;
      this.#buffer = end === -1 ? "" : this.#buffer.slice(end + width);
      if (!line && this.#data.length) {
        const payload = this.#data.join("\n").trim();
        this.#data = [];
        if (payload) {
          yield payload;
        }
      } else if (line.startsWith("data:")) {
        this.#data.push(line.slice(line[5] === " " ? 6 : 5));
      }
    }
    if (done) {
      const tail = this.#data.join("\n").trim();
      if (tail) {
        yield tail;
      }
    }
  }
}

/** ST 可以原样返回 JSON 错误体，也可能丢失上游的 SSE Content-Type。 */
async function* readPayloads(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  diagnostics: StreamDiagnostics,
) {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const parser = new StEventParser();
  const cancel = () => {
    void reader.cancel().catch((error) => {
      diagnostics.cleanupFailure = error;
    });
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    signal.throwIfAborted();
    while (true) {
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      yield* parser.push(decoder.decode(value, { stream: !done }), done);
      if (done) {
        return;
      }
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    try {
      await reader.cancel();
    } catch (error) {
      diagnostics.cleanupFailure = error;
    }
    reader.releaseLock();
  }
}

function decodeChunk(payload: string): JsonObject {
  let chunk: JsonObject;
  try {
    chunk = JSON.parse(payload);
  } catch (cause) {
    throw new Error("响应流包含无效 JSON：" + payload, { cause });
  }
  if (!chunk || typeof chunk !== "object") {
    throw new Error("模型响应格式错误：" + payload, { cause: chunk });
  }
  if (chunk.error != null || chunk.quota_error === true) {
    throw new Error("模型服务错误：" + payload, { cause: chunk.error });
  }
  return chunk;
}

function checkDelta(delta: JsonObject, payload: string) {
  for (const key of ["reasoning_content", "reasoning", "reasoning_text", "thinking", "content"]) {
    if (delta[key] != null && typeof delta[key] !== "string") {
      throw new Error("模型返回了非文本内容：" + payload, { cause: delta });
    }
  }
  const calls = delta.tool_calls;
  if (
    calls != null &&
    (!Array.isArray(calls) ||
      calls.some((call) => !call || typeof call !== "object" || Array.isArray(call)))
  ) {
    throw new Error("tool_calls 必须为数组且元素为对象：" + payload, { cause: delta });
  }
}

function summarizeDelta(
  summary: StreamEventSummary,
  finishReason: string | null,
  delta: JsonObject,
): StreamEventSummary {
  return {
    ...summary,
    choiceCount: 1,
    finishReason,
    delta: Object.fromEntries(
      Object.entries(delta).map(([key, value]) => [
        key,
        {
          type: value === null ? "null" : Array.isArray(value) ? "array" : typeof value,
          ...(typeof value === "string" || Array.isArray(value) ? { length: value.length } : {}),
        },
      ]),
    ),
  };
}
const encoder = new TextEncoder();
function encode(chunk: JsonObject) {
  return encoder.encode("data: " + JSON.stringify(chunk) + "\n\n");
}

/** 只转换 ST 的协议差异，消息、用量、思考和工具事件由 Pi 生成。 */
async function* normalizedFrames(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  exchange: ChatCompletionsExchange,
  diagnostics: StreamDiagnostics,
) {
  let eventIndex = 0;
  let finishReason: string | undefined;
  for await (const payload of readPayloads(body, signal, diagnostics)) {
    if (payload === "[DONE]") {
      if (!finishReason) {
        yield encode({ choices: [{ finish_reason: "stop" }] });
      }
      return;
    }
    const summary = { eventIndex: ++eventIndex, payloadCharacters: payload.length };
    diagnostics.lastEvent = summary;
    const chunk = decodeChunk(payload);
    if (!Array.isArray(chunk.choices) || chunk.choices.length > 1) {
      throw new Error("模型传输需要单个 choice：" + payload, { cause: chunk });
    }
    if (!chunk.choices.length) {
      yield encode(chunk);
      continue;
    }
    const choice = chunk.choices[0];
    const delta: JsonObject = choice.delta ?? {};
    diagnostics.lastEvent = summarizeDelta(
      { ...summary, fields: Object.keys(chunk) },
      choice.finish_reason,
      delta,
    );
    if (
      finishReason &&
      (choice.finish_reason != null || Object.values(delta).some((v) => v != null && v !== ""))
    ) {
      throw new Error("模型结束后继续返回内容：" + payload, { cause: chunk });
    }
    checkDelta(delta, payload);
    exchange.observeDelta(delta);
    if (choice.finish_reason === "function_call") {
      choice.finish_reason = "tool_calls";
    }
    finishReason ??= choice.finish_reason;
    // 同一帧有正文和思考时，Pi 默认先推送正文。Phone 的过程区需要先显示思考。
    if (delta.reasoning_content && delta.content) {
      yield encode({ choices: [{ delta: { reasoning_content: delta.reasoning_content } }] });
      delete delta.reasoning_content;
      delete delta.reasoning;
      delete delta.reasoning_text;
    }
    yield encode(chunk);
  }
  if (!finishReason) {
    throw new Error("模型响应流意外中断（缺少 [DONE] 和结束原因）");
  }
}

/** 按 SDK 的读取速度转发。遇到 DONE 即关闭，避免等待保持连接的上游。 */
export function observeResponse(
  response: Response,
  signal: AbortSignal,
  exchange: ChatCompletionsExchange,
  diagnostics: StreamDiagnostics,
) {
  if (!response.body) {
    throw new Error("模型响应没有可读流");
  }
  const frames = normalizedFrames(response.body, signal, exchange, diagnostics);
  return new Response(
    new ReadableStream<Uint8Array>(
      {
        async pull(controller) {
          try {
            const next = await frames.next();
            if (next.done) {
              controller.close();
            } else {
              controller.enqueue(next.value);
            }
          } catch (error) {
            diagnostics.failure = error;
            controller.error(error);
          }
        },
        async cancel() {
          await frames.return(undefined);
        },
      },
      { highWaterMark: 0 },
    ),
    { headers: { "Content-Type": "text/event-stream" } },
  );
}

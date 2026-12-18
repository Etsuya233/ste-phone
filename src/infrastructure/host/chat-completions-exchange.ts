import type { AssistantMessage, TranscriptContext, Model, ToolCall } from "@earendil-works/pi-ai";
import type { AiConnection } from "../../core/ai/public.ts";

const REASONING_FIELDS = ["reasoning_content", "reasoning", "reasoning_text", "thinking"] as const;
type ReasoningField = (typeof REASONING_FIELDS)[number];
type JsonObject = Record<string, unknown>;
type ReasoningDetail = JsonObject & { type: string };

interface ExchangeMetadata {
  customUrl: string;
  connectionId: string;
  reasoningField?: ReasoningField;
  reasoningText: string;
  reasoningDetails: ReasoningDetail[];
  googleSignatures: Record<string, string>;
}

type ExchangeMessage = AssistantMessage & { stChatCompletions?: ExchangeMetadata };

interface ObservedToolCall {
  id?: string;
  arguments?: string;
  name?: string;
  thoughtSignature?: string;
}

function asObject(value: unknown): JsonObject | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonObject)
    : undefined;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function objectItems(value: unknown): JsonObject[] {
  return Array.isArray(value) ? value.map(asObject).filter((item) => item !== undefined) : [];
}

function isComplete(message: AssistantMessage): boolean {
  return message.stopReason === "stop" || message.stopReason === "toolUse";
}

function appendReasoningDetails(details: ReasoningDetail[], incoming: unknown): void {
  const priorCount = details.length;
  const merged = new Set<number>();
  for (const item of objectItems(incoming)) {
    if (typeof item.type !== "string") {
      continue;
    }
    const detail = item as ReasoningDetail;
    const field = detail.type === "reasoning.text" ? "text" : "summary";
    if (detail.type === "reasoning.text" || detail.type === "reasoning.summary") {
      const matching = details.slice(0, priorCount).flatMap((earlier, index) => {
        const sameIndex = typeof detail.index === "number" && earlier.index === detail.index;
        const sameId = stringValue(detail.id) !== undefined && earlier.id === detail.id;
        const compatible = ["index", "id", "format"].every(
          (key) => earlier[key] == null || detail[key] == null || earlier[key] === detail[key],
        );
        return earlier.type === detail.type && (sameIndex || sameId) && compatible ? [index] : [];
      });
      const index = matching[0];
      const earlier = index === undefined ? undefined : details[index];
      // 签名表示该块已结束。加密块和无法判断归属的块各自保留。
      if (
        index !== undefined &&
        earlier &&
        matching.length === 1 &&
        !merged.has(index) &&
        !stringValue(earlier.signature)
      ) {
        const prefix = stringValue(earlier[field]);
        const suffix = stringValue(detail[field]);
        details[index] = {
          ...earlier,
          ...Object.fromEntries(Object.entries(detail).filter(([, value]) => value != null)),
          ...(prefix !== undefined ? { [field]: prefix + (suffix ?? "") } : {}),
        };
        merged.add(index);
        continue;
      }
    }
    details.push(detail);
  }
}

/** Pi 会宽松补全流式 JSON。工具执行前必须用完整的原始参数重新校验。 */
function completeArguments(name: string, raw: string | undefined): ToolCall["arguments"] {
  if (raw === "") {
    return {};
  }
  if (raw === undefined) {
    throw new Error("工具 " + name + " 缺少参数");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (cause) {
    throw new Error("工具 " + name + " 的参数不是有效 JSON：" + raw, { cause });
  }
  const args = asObject(parsed);
  if (!args) {
    throw new Error("工具 " + name + " 的参数必须是对象：" + raw, { cause: parsed });
  }
  return args as ToolCall["arguments"];
}

/** 一次请求独占一个实例，按上游索引汇总并行工具分片。 */
export class ChatCompletionsExchange {
  readonly #calls = new Map<number, ObservedToolCall>();
  readonly #ids = new Map<string, number>();
  readonly #metadata: ExchangeMetadata;

  constructor(connection: AiConnection) {
    this.#metadata = {
      customUrl: connection.baseUrl,
      connectionId: connection.id,
      reasoningText: "",
      reasoningDetails: [],
      googleSignatures: {},
    };
  }

  observeDelta(delta: JsonObject) {
    const meta = this.#metadata;
    appendReasoningDetails(meta.reasoningDetails, delta.reasoning_details);
    // 签名仅由本层回放，避免 Pi 将加密块绑定到同 ID 的另一个工具。
    delete delta.reasoning_details;
    const field = REASONING_FIELDS.find((key) => stringValue(delta[key]) !== undefined);
    if (field) {
      const text = delta[field] as string;
      meta.reasoningField ??= field;
      meta.reasoningText += text;
      delta.reasoning_content = text;
    }
    if (delta.function_call != null) {
      delta.tool_calls = [{ index: 0, id: "legacy-call-0", function: delta.function_call }];
      delete delta.function_call;
    }
    for (const call of objectItems(delta.tool_calls)) {
      this.#observeToolCall(call);
    }
  }

  #observeToolCall(delta: JsonObject) {
    const id = stringValue(delta.id);
    const index = delta.index ?? (id ? this.#ids.get(id) : undefined);
    if (typeof index !== "number" || !Number.isInteger(index) || index < 0) {
      throw new Error("工具调用 index 无效：" + JSON.stringify(delta), { cause: delta });
    }
    const call = this.#calls.get(index) ?? {};
    this.#calls.set(index, call);
    if (id) {
      if ((call.id && call.id !== id) || (this.#ids.has(id) && this.#ids.get(id) !== index)) {
        throw new Error("上游响应包含重复或不一致的工具调用 ID：" + id);
      }
      call.id = id;
      this.#ids.set(id, index);
    }
    const fn = asObject(delta.function);
    if (delta.custom != null || (fn?.arguments != null && typeof fn.arguments !== "string")) {
      throw new Error("工具调用参数必须是 JSON 字符串");
    }
    if (typeof fn?.name === "string") {
      call.name = (call.name ?? "") + fn.name;
    }
    if (typeof fn?.arguments === "string") {
      call.arguments = (call.arguments ?? "") + fn.arguments;
    }
    const google = asObject(asObject(delta.extra_content)?.google);
    call.thoughtSignature ??= stringValue(google?.thought_signature);
  }

  finish(message: AssistantMessage): AssistantMessage {
    if (message.stopReason === "length" && this.#calls.size) {
      throw new Error("模型输出达到上限，工具调用未完成");
    }
    if (!isComplete(message)) {
      return message;
    }
    const calls = message.content.filter((block) => block.type === "toolCall");
    if (calls.length !== this.#calls.size || (message.stopReason === "toolUse" && !calls.length)) {
      throw new Error("上游响应包含无法关联的工具调用");
    }
    const signatures: [string, string][] = [];
    for (const tool of calls) {
      const index = this.#ids.get(tool.id);
      const raw = index === undefined ? undefined : this.#calls.get(index);
      if (!raw?.name) {
        throw new Error("工具调用缺少 id 或名称");
      }
      tool.name = raw.name;
      tool.arguments = completeArguments(tool.name, raw.arguments);
      if (raw.thoughtSignature) {
        signatures.push([tool.id, raw.thoughtSignature]);
      }
    }
    const meta = this.#metadata;
    if (meta.reasoningField || meta.reasoningDetails.length || signatures.length) {
      meta.googleSignatures = Object.fromEntries(signatures);
      (message as ExchangeMessage).stChatCompletions = meta;
    }
    return message;
  }
}

/** 思考不交给 Pi 做跨模型转换。旧版地图消息没有来源，仍保留正文和工具。 */
export function prepareContext(context: TranscriptContext): TranscriptContext {
  return {
    ...context,
    messages: context.messages.map((message) => {
      if (
        message.role === "user" &&
        Array.isArray(message.content) &&
        message.content.every((part) => part.type === "text")
      ) {
        return { ...message, content: message.content.map((part) => part.text).join("\n") };
      }
      if (message.role !== "assistant") {
        return message;
      }
      const content = message.content
        .filter((block) => block.type !== "thinking")
        .map((block) => {
          if (block.type === "toolCall" && block.thoughtSignature) {
            const copy = { ...block };
            delete copy.thoughtSignature;
            return copy;
          }
          return block;
        });
      return { ...message, content };
    }),
  };
}

/** 对齐 Pi 实际发出的助手轮次，思考与签名只回传给原连接的同一模型。 */
export function decorateRequest(
  context: TranscriptContext,
  payload: JsonObject,
  model: Model<"openai-completions">,
  connection: AiConnection,
) {
  const assistants = context.messages.filter(
    (m): m is ExchangeMessage =>
      m.role === "assistant" &&
      m.stopReason !== "error" &&
      m.stopReason !== "aborted" &&
      m.content.some(
        (block) =>
          block.type === "toolCall" || (block.type === "text" && block.text.trim().length > 0),
      ),
  );
  const wireAssistants = objectItems(payload.messages).filter((m) => m.role === "assistant");
  for (const [index, message] of assistants.entries()) {
    const captured = message.stChatCompletions;
    if (
      !captured ||
      !captured.connectionId ||
      !isComplete(message) ||
      message.model !== model.id ||
      message.api !== model.api ||
      message.provider !== model.provider ||
      captured.customUrl !== connection.baseUrl ||
      captured.connectionId !== connection.id
    ) {
      continue;
    }
    const wire = wireAssistants[index];
    if (!wire || assistants.length !== wireAssistants.length) {
      throw new Error("无法将上游推理数据与已序列化的助手消息对应");
    }
    const wireCalls = objectItems(wire.tool_calls);
    const wireIds = new Set(wireCalls.map((call) => call.id));
    if (message.content.some((block) => block.type === "toolCall" && !wireIds.has(block.id))) {
      throw new Error("无法将上游推理数据与已序列化的工具调用对应");
    }
    if (captured.reasoningDetails.length > 0) {
      wire.reasoning_details = captured.reasoningDetails;
    } else if (captured.reasoningField) {
      wire[captured.reasoningField] = captured.reasoningText;
    }
    for (const call of wireCalls) {
      const id = stringValue(call.id);
      if (id && Object.hasOwn(captured.googleSignatures, id)) {
        call.extra_content = { google: { thought_signature: captured.googleSignatures[id] } };
      }
    }
  }
}

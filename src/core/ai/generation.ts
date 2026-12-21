import { contentText, normalizeContext } from "@earendil-works/pi-ai";
import { createCompletionModel } from "./model.ts";
import type { AiConnection, AiOperation, AiTransport } from "./public.ts";

/** 单轮文本任务只读取一条 Pi 回复。是否接受截断内容由调用方决定。 */
export async function generateText(input: {
  transport: AiTransport;
  connection: AiConnection & { model: string };
  app: AiOperation["app"];
  operation: string;
  prompt: string;
  systemPrompt: string;
  maxTokens: number;
  signal: AbortSignal;
  timeoutMs?: number;
  onText?: (text: string) => void;
  onThinking?: () => void;
}) {
  const { transport, connection, app, operation, signal, timeoutMs } = input;
  signal.throwIfAborted();
  const requestSignal =
    timeoutMs === undefined ? signal : AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
  const stream = transport.createStream(connection, { app, operation });
  const context = normalizeContext({
    systemPrompt: input.systemPrompt,
    messages: [{ role: "user", content: input.prompt, timestamp: Date.now() }],
  });
  const events = await stream(createCompletionModel(connection.model), context, {
    signal: requestSignal,
    maxTokens: input.maxTokens,
  });
  let preview = "";
  for await (const event of events) {
    if (requestSignal.aborted) {
      break;
    }
    if (event.type === "thinking_delta") {
      input.onThinking?.();
    }
    if (event.type === "text_delta" && input.onText) {
      preview += event.delta;
      input.onText(preview);
    }
  }
  const reply = await events.result();
  signal.throwIfAborted();
  if (requestSignal.aborted) {
    throw new Error(operation + "超时", { cause: requestSignal.reason });
  }
  if (reply.stopReason === "error" || reply.stopReason === "aborted") {
    throw new Error(reply.errorMessage, { cause: reply });
  }
  const calls = reply.content.filter((block) => block.type === "toolCall");
  if (calls.length || reply.stopReason === "toolUse") {
    throw new Error(
      operation + "未注册工具，收到工具调用：" + calls.map((c) => c.name).join("、"),
      { cause: reply },
    );
  }
  return { text: contentText(reply.content, ""), truncated: reply.stopReason === "length" };
}

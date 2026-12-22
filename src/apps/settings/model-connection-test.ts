import { uuidv7 } from "@earendil-works/pi-ai";
import { generateText } from "../../core/ai/generation.ts";
import type { AiTransport } from "../../core/ai/public.ts";
import { validateModelConnection, type ModelConnection } from "./model-connections.ts";
export interface TextCompletion {
  text: string;
  truncated: boolean;
}
export type TestModelConnection = (
  connection: ModelConnection,
  signal: AbortSignal,
  onText?: (text: string) => void,
) => Promise<TextCompletion>;
interface ConnectionTestOptions {
  timeoutMs?: number;
}
export function createModelConnectionTest(
  transport: AiTransport,
  options: ConnectionTestOptions = {},
): TestModelConnection {
  const timeoutMs = options.timeoutMs ?? 60_000;
  return async (input, signal, onText) => {
    signal.throwIfAborted();
    const connection = validateModelConnection({
      ...input,
      customHeaders: { ...input.customHeaders },
    });

    const result = await generateText({
      sessionId: uuidv7(),
      transport,
      connection,
      operation: "连接测试",
      app: "settings",
      systemPrompt: "Reply with a short greeting.",
      prompt: "Hello.",
      signal,
      onText,
      maxTokens: 64,
      timeoutMs,
    });
    if (!result.text.trim()) {
      throw new Error("连接测试收到空回复");
    }
    return result;
  };
}

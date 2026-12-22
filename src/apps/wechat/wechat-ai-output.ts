import { generateText } from "../../core/ai/generation.ts";
import type { AiTransport } from "../../core/ai/public.ts";
import type { ModelConnectionSnapshot } from "../settings/public.ts";

/** 每次显式动作仅一次模型调用，不注册工具，整次文本完成后才交给协议校验。 */
export async function generateWechatOutput(input: {
  sessionId: string;
  transport: AiTransport;
  connection: ModelConnectionSnapshot;
  prompt: string;
  systemPrompt: string;
  operation: string;
  subject: string;
  signal: AbortSignal;
}): Promise<string> {
  const { text, truncated } = await generateText({
    ...input,
    app: "wechat",
    maxTokens: 10240,
    timeoutMs: 300000,
  });
  if (truncated) {
    throw new Error(input.subject + "生成达到输出上限，未保存部分内容");
  }
  return text;
}

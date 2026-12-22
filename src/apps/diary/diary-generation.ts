import { generateText, textSessionId } from "../../core/ai/generation.ts";
import { diarySystemPrompt } from "./diary-prompt.ts";
import type { AiTransport } from "../../core/ai/public.ts";
import type { ModelConnectionSnapshot } from "../settings/public.ts";
import { diaryAuthorKey, type DiaryBookAuthor } from "./diary-books.ts";
import type { DiarySettings } from "./diary.ts";

/** 日记只接收完整正文；截断处理归日记应用所有。 */
export async function generateDiaryText(input: {
  chatId: string;
  author: DiaryBookAuthor;
  transport: AiTransport;
  connection: ModelConnectionSnapshot;
  settings: DiarySettings;
  prompt: string;
  signal: AbortSignal;
  onThinking(): void;
  imagePromptOnly?: boolean;
}): Promise<string> {
  const { text, truncated } = await generateText({
    ...input,
    sessionId: textSessionId(
      "diary",
      input.chatId,
      diaryAuthorKey(input.author),
      input.imagePromptOnly ? "image" : "entry",
    ),
    app: "diary",
    operation: input.imagePromptOnly ? "日记配图描述" : "日记生成",
    systemPrompt: input.imagePromptOnly
      ? '根据已保存的日记正文与作者，提炼一幅配图的画面描述。只输出JSON对象 {"imagePrompt":"非空画面描述"}，不改写日记，不添加重大事实。人物使用正文与作者中的明确姓名，避免仅写“我”“他”“她”，以便匹配参考图；不臆造外貌。'
      : diarySystemPrompt,
    maxTokens: input.settings.maxTokens,
    timeoutMs: input.settings.timeoutSeconds * 1000,
  });
  if (truncated) {
    throw new Error("日记达到输出上限，正文未保存，请增加输出上限后重试");
  }
  const body = text.trim();
  if (!body) {
    throw new Error("模型返回了空日记");
  }
  return body;
}

export function parseDiaryReply(text: string): { body: string; imagePrompt: string } {
  const value = JSON.parse(text) as Record<string, unknown>;
  if (typeof value.body !== "string" || !value.body.trim()) {
    throw new Error("日记回复缺少有效正文 body");
  }
  return { body: value.body.trim(), imagePrompt: parseImagePrompt(value) };
}

export function parseImagePrompt(value: Record<string, unknown>): string {
  if (typeof value.imagePrompt !== "string" || !value.imagePrompt.trim()) {
    throw new Error("日记回复缺少有效配图描述 imagePrompt");
  }
  return value.imagePrompt.trim();
}

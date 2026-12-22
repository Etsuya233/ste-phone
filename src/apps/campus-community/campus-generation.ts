import { generateText, textSessionId } from "../../core/ai/generation.ts";
import type { AiTransport } from "../../core/ai/public.ts";
import type { DataAppPublic } from "../data-source/public.ts";
import type { ModelConnectionsReader } from "../settings/public.ts";
import type { CampusBatch, CampusGenerationRequest } from "./campus-domain.ts";
import { parseCampusBatch } from "./campus-output.ts";
import { campusSystemPrompt, readCampusPrompt } from "./campus-prompt.ts";

export async function generateCampusBatch(
  deps: { data: DataAppPublic; connections: ModelConnectionsReader; transport: AiTransport },
  request: CampusGenerationRequest,
  scope: { chatId: string; space: string },
  signal: AbortSignal,
): Promise<CampusBatch> {
  signal.throwIfAborted();
  const id = deps.connections.getSnapshot().defaultModelConnectionId;
  if (!id) {
    throw new Error("请在设置中选择默认模型连接");
  }
  const connection = deps.connections.getConnection(id);
  const context = await readCampusPrompt(deps.data, request);
  signal.throwIfAborted();
  const { text, truncated } = await generateText({
    sessionId: textSessionId(
      "campus-community",
      scope.chatId,
      scope.space,
      request.postId ? "interaction" : "post",
      request.postId ?? "",
      ...request.accountIds.toSorted(),
    ),
    app: "campus-community",
    maxTokens: 10240,
    timeoutMs: 300000,
    transport: deps.transport,
    connection,
    operation: request.postId ? "Twitter互动" : "Twitter发帖",
    prompt: JSON.stringify(context),
    systemPrompt: campusSystemPrompt(request, context.targetPost),
    signal,
  });
  if (truncated) {
    throw new Error("Twitter生成达到输出上限，整批未保存");
  }
  return parseCampusBatch(
    text,
    request.id,
    context.accounts.map(({ id }) => id),
    context.targetPost,
    context.automatic,
  );
}

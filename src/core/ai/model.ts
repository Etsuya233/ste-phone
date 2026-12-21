import type { Model } from "@earendil-works/pi-ai";
/** 连接仅声明模型 ID；容量和价格未知，实际预算由应用随请求提供。 */
export function createCompletionModel(id: string): Model<"openai-completions"> {
  return {
    id,
    name: id,
    api: "openai-completions",
    provider: "ste-phone",
    baseUrl: "/api/backends/chat-completions",
    reasoning: false,
    input: ["text"],
    contextWindow: 0,
    maxTokens: 0,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  };
}

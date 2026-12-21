import { contentText, type AssistantMessage } from "@earendil-works/pi-ai";
import type { AiOperation } from "./public.ts";

let sequence = 0;
export type AiLog = (entry: Readonly<Record<string, unknown>>) => void;

/** Pi 的同一条回复可能经历多次 HTTP 尝试，统一按请求 ID 分组。 */
export function requestLog(operation: AiOperation | undefined, log: AiLog) {
  const requestId = "phone-ai-" + ++sequence;
  const startedAt = performance.now();
  function record(event: string, details: Record<string, unknown>) {
    try {
      if (event === "request") {
        operation?.onRequest?.(requestId);
      }
      log({
        app: operation?.app,
        operation: operation?.operation ?? "模型请求",
        seat: operation?.seat,
        requestId,
        event,
        elapsedMs: Math.round(performance.now() - startedAt),
        ...details,
      });
    } catch (error) {
      console.error("[STE Phone AI] 日志写入失败", error);
    }
  }
  return {
    record,
    finish(output: AssistantMessage) {
      const { stopReason } = output;
      record(stopReason === "error" || stopReason === "aborted" ? stopReason : "complete", {
        stopReason,
        textCharacters: contentText(output.content, "").length,
        output: structuredClone(output),
      });
    },
  };
}

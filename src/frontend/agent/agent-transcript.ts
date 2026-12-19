import {
  contentText,
  type AssistantMessage,
  type Message,
  type ToolResultMessage,
  type UserMessage,
} from "@earendil-works/pi-ai";
import type { AgentToolActivity } from "./agent-activity.tsx";

type Step =
  | { type: "thinking"; thinking: string }
  | { type: "text"; text: string }
  | { type: "tool"; tool: AgentToolActivity };

export interface AssistantBlock {
  role: "assistant";
  steps: Step[];
  replies: AssistantMessage[];
  text: string;
}

// 剧情工具执行成功也可能返回查询错误，Pi 此时不会置 isError。
function toolStatus(result: ToolResultMessage): AgentToolActivity["status"] {
  if (result.isError) {
    return contentText(result.content) === "Operation aborted" ? "cancelled" : "failed";
  }
  const { details } = result;
  return typeof details === "object" && details !== null && "ok" in details && details.ok === false
    ? "failed"
    : "completed";
}

/** 只为显示合并连续回复。玩家消息自然隔开两段过程，顺序始终以 Pi 实际收到的输入为准。 */
export function agentTranscript(
  messages: readonly Message[],
  tools: readonly { name: string; label: string }[],
) {
  const blocks: (UserMessage | AssistantBlock)[] = [];
  const labels = new Map(tools.map((tool) => [tool.name, tool.label]));
  const calls = new Map<string, AgentToolActivity>();
  for (const message of messages) {
    if (message.role === "user") {
      blocks.push(message);
    }
    if (message.role === "toolResult") {
      const tool = calls.get(message.toolCallId)!;
      tool.status = toolStatus(message);
      // Pi 执行错误的 details 为空对象，实际错误原因在正文里。
      tool.output = message.isError
        ? contentText(message.content)
        : (message.details ?? contentText(message.content));
    }
    if (message.role !== "assistant") {
      continue;
    }

    // 调用 ID 只需在同一批里唯一。不同回复可以再次使用相同 ID。
    calls.clear();
    const previous = blocks.at(-1);
    const block: AssistantBlock =
      previous?.role === "assistant"
        ? previous
        : { role: "assistant", steps: [], replies: [], text: "" };
    if (block !== previous) {
      blocks.push(block);
    }
    block.replies.push(message);
    const mixed = message.content.some((part) => part.type === "toolCall");
    for (const part of message.content) {
      if (part.type === "toolCall") {
        const text = part.arguments.text;
        const label = labels.get(part.name) ?? part.name;
        const tool: AgentToolActivity = {
          id: part.id,
          name: part.name,
          label: typeof text === "string" && text ? label + " · " + text : label,
          input: part.arguments,
          status: "running",
        };
        calls.set(part.id, tool);
        block.steps.push({ type: "tool", tool });
      } else if (part.type === "text" && !mixed) {
        block.text += part.text;
      } else {
        block.steps.push(part);
      }
    }
  }
  return blocks;
}

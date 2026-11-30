import type { WechatMessage } from "../wechat.ts";
import type { wechatMemoryBoundaries } from "../wechat-memory.ts";
import { needsWechatTimeSeparator } from "../wechat-time.ts";

type Boundary = ReturnType<typeof wechatMemoryBoundaries>[number];

export type WechatTimelineRow =
  | {
      readonly key: string;
      readonly type: "message";
      readonly message: WechatMessage;
      readonly index: number;
      readonly showTime: boolean;
    }
  | { readonly key: string; readonly type: "barrier"; readonly boundary: Boundary };

/** 屏障位置按完整历史计数，时间分隔比较上一条保存的消息。 */
export function buildWechatTimeline(
  messages: readonly WechatMessage[] | undefined,
  boundaries: readonly Boundary[],
): readonly WechatTimelineRow[] {
  const list = messages ?? [];
  const rows: WechatTimelineRow[] = [];
  let messageIndex = 0;
  for (const boundary of boundaries) {
    while (messageIndex < boundary.position) {
      rows.push(messageRow(list, messageIndex++));
    }
    rows.push({ key: "barrier:" + boundary.barrier.id, type: "barrier", boundary });
  }
  for (; messageIndex < list.length; messageIndex += 1) {
    rows.push(messageRow(list, messageIndex));
  }
  return rows;
}

function messageRow(messages: readonly WechatMessage[], index: number): WechatTimelineRow {
  const message = messages[index]!;
  return {
    key: "message:" + message.id,
    type: "message",
    message,
    index,
    showTime: needsWechatTimeSeparator(message.createdAt, messages[index - 1]?.createdAt),
  };
}

import { useMemo, useState } from "react";
import { wechatMemoryBoundaries } from "../wechat-memory.ts";
import { pendingWechatMessages } from "../wechat.ts";
import type { WechatMessageEdit } from "../wechat-message-edit.ts";
import type { WechatConversation, WechatSnapshot } from "../wechat.ts";
import type { WechatPageProps } from "./wechat-page.tsx";
import type { useWechatReadAloud } from "./use-wechat-read-aloud.ts";

import { WechatMemoryMenu } from "./wechat-memory-menu.tsx";
import type { MemoryMenu } from "./wechat-memory-menu.tsx";
export type WechatTimelineFocus = "chat-menu" | { readonly barrierId: string };

export function useWechatMemory({
  wechat,
  state,
  navigation,
  id,
  active,
  conversation,
  speech,
}: WechatPageProps & {
  id: string;
  active: boolean;
  conversation: WechatConversation | undefined;
  speech: ReturnType<typeof useWechatReadAloud>;
}) {
  const [selection, setMenu] = useState<MemoryMenu | null>(null);
  // 保存期间仍可阅读旧消息，提交后关闭已失去目标的菜单。
  const menu =
    (selection?.type === "message" || selection?.type === "confirm-delete") &&
    !conversation?.messages.some((message) => message.id === selection.id)
      ? null
      : selection;
  const [focus, setFocus] = useState<WechatTimelineFocus | null>(null);
  const accountId = state.data.account?.id;
  const { boundaries, effective, pendingCount, skippedPending, error } = useMemo(
    () => readMemoryMenuContext(conversation, accountId),
    [conversation, accountId],
  );
  const lockReason = memoryLockReason(state);
  const disabled = !!lockReason || !!error || !accountId || state.loading || !!state.error;
  const selectedMessage =
    menu?.type === "message" ? conversation?.messages.find(({ id }) => id === menu.id) : undefined;

  async function insert(after: string | null) {
    const barrierId = await wechat.memory.insert(id, after);
    if (barrierId) {
      setFocus({ barrierId });
    }
  }
  async function remove(barrierId: string) {
    await wechat.memory.delete(id, barrierId);
    setFocus("chat-menu");
  }
  async function editMessage(messageId: string, action: WechatMessageEdit) {
    await wechat.editMessage(id, messageId, action);
    if (action === "delete") {
      setFocus("chat-menu");
    }
  }
  return {
    boundaries,
    pendingCount,
    effectiveId: effective?.barrier.id,
    error,
    focus,
    setFocus,
    menuOpen: !!menu,
    openChat: () => setMenu({ type: "chat" }),
    openMessage: (messageId: string, trigger: HTMLButtonElement) => {
      trigger.focus({ preventScroll: true });
      setMenu({ type: "message", id: messageId, trigger });
    },
    openBarrier: (barrierId: string, position: number) =>
      setMenu({ type: "barrier", id: barrierId, position }),
    sheet: menu ? (
      <WechatMemoryMenu
        key={menu.type}
        menu={menu}
        accountId={state.data.account?.id}
        conversation={conversation}
        effective={effective}
        active={active}
        skippedPending={skippedPending}
        lockReason={lockReason}
        disabled={disabled}
        readAloudAction={speech.actionFor(selectedMessage)}
        onProfile={() =>
          navigation.push({ page: conversation?.kind === "group" ? "group-details" : "person", id })
        }
        onRound={
          conversation?.kind === "group" && conversation.memberIds.length > 1
            ? () => navigation.push({ page: "group-round", id })
            : undefined
        }
        onInsert={(after) => void insert(after)}
        onToggle={(barrierId, enabled) => void wechat.memory.setEnabled(id, barrierId, enabled)}
        onDelete={(barrierId) => void remove(barrierId)}
        onEdit={(messageId, action) => void editMessage(messageId, action)}
        onConfirmDelete={(id, trigger) => setMenu({ type: "confirm-delete", id, trigger })}
        onDismiss={() => setMenu(null)}
      />
    ) : null,
  };
}

function readMemoryMenuContext(
  conversation: WechatConversation | undefined,
  accountId: string | undefined,
) {
  let boundaries: ReturnType<typeof wechatMemoryBoundaries> = [];
  let effective: (typeof boundaries)[number] | undefined;
  let skippedPending = 0;
  let pendingCount = 0;
  let error: string | null = null;
  try {
    if (conversation) {
      boundaries = wechatMemoryBoundaries(conversation);
      effective = boundaries.findLast(({ barrier }) => barrier.enabled);
      // 只随会话或帐号变化重算，输入草稿不遍历消息。计数排除本轮屏障前的消息。
      const queued = accountId ? pendingWechatMessages(conversation, accountId) : [];
      if (effective && effective.position > 0 && queued.length) {
        const pending = new Set(queued);
        for (let index = 0; index < effective.position; index += 1) {
          skippedPending += Number(pending.has(conversation.messages[index]!));
        }
      }
      pendingCount = queued.length - skippedPending;
    }
  } catch (failure) {
    error = (failure as Error).message;
  }
  return { boundaries, effective, pendingCount, skippedPending, error };
}

/** 屏障编辑与回复、消息保存共用写入互斥，就地说明当前不能修改的原因。 */
function memoryLockReason(state: WechatSnapshot): string | null {
  if (state.chatMediaBusy) {
    return "图片处理中，暂不可修改";
  }
  if (state.barrierSaving) {
    return "屏障保存中，暂不可修改";
  }
  switch (state.reply.status) {
    case "sending":
      return "消息发送中，暂不可修改";
    case "running":
      return "AI 回复中，可先停止再修改";
    case "saving":
      return "回复保存中，暂不可修改";
    case "idle":
    case "error":
      break;
  }
  if (["running", "saving"].includes(state.momentGeneration.status)) {
    return "朋友圈任务进行中，暂不可修改";
  }
  return state.writeBusy ? "消息保存中，暂不可修改" : null;
}

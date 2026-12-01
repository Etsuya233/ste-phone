import { useRef, useState, useSyncExternalStore } from "react";
import type { ChatContext, PhoneChat } from "../../../core/chat/public.ts";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
import { createChatBackup, parseChatBackup, type ChatBackupStorage } from "../chat-backup.ts";

interface RestorePreview {
  target: PhoneChat;
  backup: ReturnType<typeof parseChatBackup>;
}

export function ChatDataPage({
  chat,
  storage,
  onBack,
}: {
  chat: ChatContext;
  storage: ChatBackupStorage;
  onBack: () => void;
}) {
  const current = useSyncExternalStore(chat.subscribe, chat.getSnapshot);
  const input = useRef<HTMLInputElement>(null);
  const pickerTarget = useRef<PhoneChat | null>(null);
  const [preview, setPreview] = useState<RestorePreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function download(target: PhoneChat) {
    setError("");
    try {
      const backup = createChatBackup(target, storage.readSavedPhone(target));
      const file = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `ste-phone-chat-${backup.exportedAt.slice(0, 10)}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    }
  }

  async function load(file: File, target: PhoneChat) {
    setBusy(true);
    setPreview(null);
    setError("");
    try {
      const backup = parseChatBackup(await file.text());
      if (target !== chat.getSnapshot()) {
        throw new Error("当前聊天已变化，请重新选择备份文件");
      }
      setPreview({ target, backup });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function restore(confirmed: RestorePreview) {
    setBusy(true);
    setError("");
    try {
      await storage.replaceSavedPhone(confirmed.target, confirmed.backup.ste_phone);
      window.location.reload();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      setBusy(false);
    }
  }

  const canRestore = preview !== null && preview.target === current;
  return (
    <Page navBar={<NavBar title="聊天数据" back={{ label: "设置", onClick: onBack }} />}>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file && pickerTarget.current) {
            void load(file, pickerTarget.current);
          }
        }}
      />
      <GroupedList description="备份包含当前聊天已保存的小手机数据和引用。ST 聊天正文、STE Memory、媒体文件及全局设置各自保存在原处。">
        <ListCell title="当前聊天" subtitle={current?.name ?? "请先打开一个 ST 聊天"} />
        <ListCell
          title="导出 JSON"
          disabled={!current || busy}
          onClick={() => current && download(current)}
        />
        <ListCell
          title="选择备份文件"
          disabled={!current || busy}
          onClick={() => {
            pickerTarget.current = current;
            input.current!.click();
          }}
        />
      </GroupedList>
      {canRestore && (
        <RestoreConfirmation
          preview={preview}
          busy={busy}
          onConfirm={() => void restore(preview)}
          onCancel={() => {
            setPreview(null);
            setError("");
          }}
        />
      )}
      {(error || (preview && !canRestore)) && (
        <GroupedList>
          <ListCell
            title={<span role="alert">{error || "当前聊天已变化，请重新选择备份文件"}</span>}
          />
        </GroupedList>
      )}
    </Page>
  );
}

function RestoreConfirmation({
  preview,
  busy,
  onConfirm,
  onCancel,
}: {
  preview: RestorePreview;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <GroupedList title="恢复预览">
      <ListCell title="来源聊天" subtitle={preview.backup.sourceChat.name} />
      <ListCell title="导出时间" subtitle={new Date(preview.backup.exportedAt).toLocaleString()} />
      <ListCell title="恢复到" subtitle={preview.target.name} />
      <ListCell
        title="覆盖确认"
        subtitle="如果 ST 正在生成回复或保存聊天，请等它完成后再恢复。恢复会覆盖目标聊天的小手机数据并刷新整个页面，未保存的草稿会丢失。"
      />
      <ListCell title={busy ? "正在恢复…" : "覆盖并刷新"} disabled={busy} onClick={onConfirm} />
      <ListCell title="取消恢复" disabled={busy} onClick={onCancel} />
    </GroupedList>
  );
}

import { ActionSheet } from "../../../frontend/foundation/action-sheet.tsx";
import { Alert } from "../../../frontend/foundation/alert.tsx";
import type { MapSnapshot } from "../map.ts";

export type MapAction = "menu" | "confirm" | null;

export function MapAgentActions({
  active,
  action,
  onAction,
  state,
  hasDraft,
  selection,
  collapsed,
  onResize,
  onClear,
}: {
  active: boolean;
  action: MapAction;
  onAction(action: MapAction): void;
  state: MapSnapshot;
  hasDraft: boolean;
  selection: string | null;
  collapsed: boolean;
  onResize(): void;
  onClear(): void;
}) {
  if (!action) {
    return null;
  }
  const removed = [
    state.conversation.length && `${state.conversation.length} 轮对话`,
    hasDraft && "未发送的指令",
    state.proposal && "待确认的修改提案",
    selection,
    !state.proposal && state.highlightIds.length > 0 && "查询高亮",
  ].filter(Boolean);
  const dismiss = () => onAction(null);
  if (action === "menu") {
    return (
      <ActionSheet
        active={active}
        label="地图助手操作"
        onDismiss={dismiss}
        actions={[
          { label: collapsed ? "全屏显示" : "收起面板", onClick: onResize },
          {
            label: "清空对话",
            destructive: true,
            disabled: !removed.length,
            onClick: () => onAction("confirm"),
          },
        ]}
      />
    );
  }
  return (
    <Alert
      active={active}
      title="清空地图助手对话？"
      onDismiss={dismiss}
      actions={[
        { label: "取消", primary: true, onClick: dismiss },
        {
          label: "清空对话",
          destructive: true,
          onClick: () => {
            onClear();
            dismiss();
          },
        },
      ]}
    >
      {`将清除 ${removed.join("、")}，无法恢复。\n已保存的地图和撤销记录会保留。`}
    </Alert>
  );
}

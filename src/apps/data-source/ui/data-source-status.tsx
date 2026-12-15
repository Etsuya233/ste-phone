import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import type { DataSourceSnapshot } from "../public.ts";

export interface RequestStatus {
  loading: boolean;
  error?: string;
  stale: boolean;
}

function revealSource(event: React.MouseEvent<HTMLElement>) {
  const details = event.currentTarget.closest("details")!;
  requestAnimationFrame(() => {
    if (details.open && details.isConnected) {
      details.scrollIntoView({ block: "nearest" });
    }
  });
}

export function SourceInfo({
  state,
  status,
}: {
  state: DataSourceSnapshot;
  status: RequestStatus;
}) {
  const { context } = state;
  const error = status.error ?? state.error;
  const warning = !!error || !context.available;
  const label = !context.available
    ? "未连接"
    : error
      ? "读取失败"
      : status.loading
        ? "读取中"
        : "已连接";
  return (
    <details className="data-source-info" open={warning}>
      <summary onClick={revealSource}>
        数据来源
        <span className={warning ? "data-error" : undefined}>{label}</span>
      </summary>
      <GroupedList description="人物编辑仅在当前聊天生效。">
        <ListCell title="来源" value={context.sourceName} />
        <ListCell title="当前对话" subtitle={context.chatName ?? "尚未选择已保存的对话"} />
        <ListCell title="记忆空间" subtitle={context.spaceName ?? "尚未就绪"} />
        {state.loadedAt && (
          <ListCell title="最近读取" subtitle={new Date(state.loadedAt).toLocaleString()} />
        )}
      </GroupedList>
    </details>
  );
}

export function DataNotices({
  state,
  status,
}: {
  state: DataSourceSnapshot;
  status: RequestStatus;
}) {
  const error = status.error ?? state.error;
  return (
    <div className="data-notices" aria-live="polite" aria-atomic="true">
      {status.loading && <p>正在读取最新资料…</p>}
      {state.context.message && <p>{state.context.message}</p>}
      {error && (
        <p role="alert" className="data-error">
          {error}
        </p>
      )}
      {status.stale && <p>当前显示上次成功读取的资料，等待更新。</p>}
    </div>
  );
}

export function RecordOrigin({ state, id }: { state: DataSourceSnapshot; id: string }) {
  return (
    <details className="data-source-info data-origin">
      <summary onClick={revealSource}>来源信息</summary>
      <GroupedList>
        <ListCell title="来源" value={state.sourceId ?? state.context.sourceName} />
        <ListCell title="范围" value={state.context.scopeId ?? undefined} />
        <ListCell title="条目" value={id} />
      </GroupedList>
    </details>
  );
}

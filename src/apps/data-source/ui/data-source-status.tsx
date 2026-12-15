import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import type { DataSourceSnapshot, PhoneBackground } from "../public.ts";

const statusNames = {
  unavailable: "未连接",
  idle: "待更新",
  loading: "读取中",
  ready: "已连接",
  error: "读取失败",
} as const;

function revealSource(event: React.MouseEvent<HTMLElement>) {
  const details = event.currentTarget.closest("details")!;
  // 主动展开时，将新增内容移到导航栏和 Home 条之间。连接异常时自动展开不抢滚动位置。
  requestAnimationFrame(() => {
    if (details.open && details.isConnected) {
      details.scrollIntoView({ block: "nearest" });
    }
  });
}

export function SourceInfo({ state }: { state: DataSourceSnapshot }) {
  const { context, status } = state;
  const warning =
    status === "error" ||
    status === "unavailable" ||
    !!state.data?.backgroundError ||
    (state.stale && status !== "loading");
  return (
    <details className="data-source-info" open={warning}>
      <summary onClick={revealSource}>
        数据来源
        <span className={warning ? "data-error" : undefined}>
          {state.data?.backgroundError ? "资料不完整" : statusNames[status]}
        </span>
      </summary>
      <GroupedList description="人物编辑仅在当前聊天生效。">
        <ListCell title="来源" value={context.sourceName} />
        {state.data?.backgroundError && (
          <ListCell title="具体原因" subtitle={state.data.backgroundError} />
        )}
        <ListCell title="当前对话" subtitle={context.chatName ?? "尚未选择已保存的对话"} />
        <ListCell title="记忆空间" subtitle={context.spaceName ?? "尚未就绪"} />
        {state.loadedAt && (
          <ListCell title="最近读取" subtitle={new Date(state.loadedAt).toLocaleString()} />
        )}
      </GroupedList>
    </details>
  );
}

export function DataNotices({ state }: { state: DataSourceSnapshot }) {
  return (
    <div className="data-notices" aria-live="polite" aria-atomic="true">
      {state.status === "loading" && <p>正在读取最新资料…</p>}
      {state.context.message && <p>{state.context.message}</p>}
      {state.error && (
        <p role="alert" className="data-error">
          {state.error}
        </p>
      )}
      {state.data?.backgroundError && (
        <p role="alert" className="data-error">
          部分资料字段缺失或类型不符，可在 Fake DBeaver 中检查来源表。
        </p>
      )}
      {state.stale && <p>当前显示上次成功读取的资料，等待更新。</p>}
    </div>
  );
}

export function RecordOrigin({ data, id }: { data: PhoneBackground; id: string }) {
  return (
    <details className="data-source-info data-origin">
      <summary onClick={revealSource}>来源信息</summary>
      <GroupedList>
        <ListCell title="来源" value={data.sourceId} />
        <ListCell title="范围" value={data.scopeId} />
        <ListCell title="条目" value={id} />
      </GroupedList>
    </details>
  );
}

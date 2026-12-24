import { useCopyText } from "../../../frontend/foundation/use-copy-text.ts";
import { TextAreaField } from "../../../frontend/foundation/text-area-field.tsx";
import { EmptyState } from "../../../frontend/foundation/empty-state.tsx";
import { Notice } from "../../../frontend/foundation/notice.tsx";
import { SearchField } from "../../../frontend/foundation/search-field.tsx";
import { NavigationStack } from "../../../frontend/foundation/navigation-stack.tsx";
import type { Navigation } from "../../../frontend/foundation/navigation-stack.tsx";
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import type { DatabaseWorkspace } from "../database-workspace.ts";
import { DatabaseResults, TablePreview } from "./table-preview.tsx";
import { Button } from "../../../frontend/foundation/button.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import { AppPage } from "../../../frontend/foundation/app-page.tsx";
import { SegmentedControl } from "../../../frontend/foundation/segmented-control.tsx";

type DatabaseRoute = { object: string | null } | { preview: string };
export function DatabaseApp({
  database,
  onHome,
  active,
}: {
  database: DatabaseWorkspace;
  onHome: () => void;
  active: boolean;
}) {
  const state = useSyncExternalStore(database.subscribe, database.getState);
  useEffect(() => {
    if (state.context.available) {
      void database.load().catch(() => {});
    }
  }, [database, state.context.chatIdentity, state.context.scopeId, state.context.available]);
  const routes: DatabaseRoute[] = [{ object: null }];
  if (state.editor.selected) {
    routes.push({ object: state.editor.selected });
  }
  return (
    <NavigationStack
      key={JSON.stringify([state.context.chatIdentity, state.context.scopeId])}
      initialRoutes={routes}
      active={active}
    >
      {(route, navigation) =>
        "preview" in route ? (
          <TablePreview database={database} name={route.preview} onBack={navigation.pop} />
        ) : (
          <DatabasePage database={database} onHome={onHome} route={route} navigation={navigation} />
        )
      }
    </NavigationStack>
  );
}
function DatabasePage({
  database,
  onHome,
  route,
  navigation,
}: {
  database: DatabaseWorkspace;
  onHome: () => void;
  route: { object: string | null };
  navigation: Navigation<DatabaseRoute>;
}) {
  const state = useSyncExternalStore(database.subscribe, database.getState);
  const { editor } = state;
  const tab = route.object ? "objects" : editor.tab;
  const clipboard = useCopyText(tab === "sql" ? editor.result : null);
  const container = useRef<HTMLDivElement>(null);

  const selected = state.schema?.objects.find((object) => object.name === route.object);
  const matches = state.schema?.objects.filter((object) =>
    `${object.name} ${object.description}`
      .toLocaleLowerCase()
      .includes(editor.search.toLocaleLowerCase()),
  );
  const hasSchema = state.schema !== null;
  const scrollKey = `${tab}:${tab === "objects" ? (route.object ?? "list") : "editor"}`;
  useLayoutEffect(() => {
    if (!hasSchema || !navigation.current) {
      return;
    }
    const content = container.current!.querySelector<HTMLDivElement>(".ios-page-content")!;
    content.scrollTop = editor.scroll[scrollKey] ?? 0;
    const chat = JSON.stringify([state.context.chatIdentity, state.context.scopeId]);
    const track = () => {
      const current = database.getState();
      if (JSON.stringify([current.context.chatIdentity, current.context.scopeId]) === chat) {
        database.edit({ scroll: { ...current.editor.scroll, [scrollKey]: content.scrollTop } });
      }
    };
    content.addEventListener("scroll", track, { passive: true });
    return () => content.removeEventListener("scroll", track);
    // editor.scroll 更新不触发页面跳转或重复恢复。
  }, [
    database,
    hasSchema,
    scrollKey,
    state.context.chatIdentity,
    state.context.scopeId,
    navigation.current,
  ]);
  const status = {
    idle: "待读取",
    loading: "刷新中",
    ready: "已就绪",
    error: "刷新失败",
    unavailable: "未连接",
  }[state.status];
  return (
    <div ref={container} className="database-app">
      <AppPage
        toast={clipboard.toast}
        className="database-page"
        title={route.object ? "对象结构" : "Fake DBeaver"}
        back={
          route.object !== null
            ? {
                label: "数据库",
                onClick: () => {
                  database.edit({ selected: null });
                  navigation.pop();
                },
              }
            : { label: "主屏幕", onClick: onHome }
        }
        actions={{
          label: "数据库操作",
          items: [
            {
              label: "刷新",
              icon: "refresh",
              disabled: state.status === "loading" || !state.context.available,
              onClick: () => void database.load(true).catch(() => {}),
            },
          ],
        }}
      >
        {!route.object && (
          <>
            <div className="database-heading">
              <strong>{state.schema?.name ?? state.context.spaceName ?? "当前数据库"}</strong>
              <span role="status">{status}</span>
              <p>
                {state.context.chatName ?? "尚未选择对话"}
                {state.loadedAt && ` · ${new Date(state.loadedAt).toLocaleTimeString()} 更新`}
              </p>
            </div>
            <SegmentedControl
              hideLabel
              label="数据库工作区"
              value={tab}
              onValueChange={(tab) => {
                database.edit({ tab: tab as "objects" | "sql", selected: null });
              }}
              options={[
                { value: "objects", label: "数据库" },
                { value: "sql", label: "SQL 查询" },
              ]}
            />
          </>
        )}
        {state.context.message && <Notice>{state.context.message}</Notice>}
        {state.error && <Notice tone="error">{state.error}</Notice>}
        {state.stale && <Notice tone="warning">来源已更新，重新执行可读取最新提交的资料。</Notice>}
        {tab === "objects" ? (
          route.object ? (
            selected ? (
              <>
                <GroupedList title={selected.name} description={selected.description}>
                  <ListCell title="数据表" value={`${selected.columns.length} 列`} />
                  <ListCell
                    title="查看数据"
                    subtitle="只读预览前 50 行"
                    onClick={() => navigation.push({ preview: selected.name })}
                  />
                </GroupedList>
                <GroupedList title="列与关联">
                  {selected.columns.map((column) => (
                    <ListCell
                      key={column.name}
                      title={column.name}
                      value={column.type}
                      subtitle={`${column.description}${column.field ? ` · 字段 ID=${column.field.id}` : ""}${column.reference ? ` · → ${column.reference.table}.${column.reference.column}${column.reference.multiple ? "（多值）" : ""}` : ""}`}
                    />
                  ))}
                </GroupedList>
              </>
            ) : (
              <EmptyState title="该对象已从当前数据库移除或暂不可用，可返回数据库列表继续浏览。" />
            )
          ) : (
            <>
              <SearchField
                className="database-search"
                label="搜索数据库对象"
                placeholder="搜索表名或说明"
                value={editor.search}
                onChange={(search) => database.edit({ search })}
              />
              <GroupedList
                title={`对象 · ${matches?.length ?? 0}`}
                description="查询 Memory 已提交的原始记录，人物资料不含手机内的覆写。"
              >
                {matches?.map((object) => (
                  <ListCell
                    key={object.name}
                    title={object.name}
                    value="TABLE"
                    subtitle={object.description}
                    onClick={() => {
                      database.edit({ selected: object.name });
                      navigation.push({ object: object.name });
                    }}
                  />
                ))}
                {matches?.length === 0 && <EmptyState title="未找到匹配的数据表。" />}
                {!state.schema ? (
                  <EmptyState
                    title={
                      state.status === "loading"
                        ? "正在读取 Memory 表结构…"
                        : "读取来源后查看数据库结构。"
                    }
                  />
                ) : null}
              </GroupedList>
              {state.schema ? (
                <GroupedList title="记忆空间">
                  <ListCell title="来源" subtitle={state.schema.sourceId} />
                  <ListCell title="当前实例" subtitle={state.schema.scopeId} />
                  <ListCell title="稳定身份" subtitle={state.schema.stableScopeId} />
                </GroupedList>
              ) : null}
            </>
          )
        ) : (
          <>
            <div className="database-query">
              <TextAreaField
                label="SQL 编辑器"
                rows={5}
                className="database-sql"
                error={editor.queryError ?? undefined}
                aria-describedby="phone-sql-limits"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                value={editor.sql}
                onChange={(event) => database.edit({ sql: event.target.value })}
              />
              <div className="database-query-actions">
                <span id="phone-sql-limits">单条只读 · 最多 200 行 · 750 ms</span>
                <Button
                  variant="filled"
                  disabled={
                    !state.schema ||
                    editor.running ||
                    !state.context.available ||
                    state.status === "loading"
                  }
                  onClick={() => void database.execute()}
                >
                  {editor.running ? "执行中…" : "执行 SQL"}
                </Button>
              </div>
            </div>
            {clipboard.error && <Notice tone="error">{clipboard.error}</Notice>}
            {editor.result ? (
              <DatabaseResults
                copy={clipboard.copy}
                result={editor.result}
                stale={editor.resultStale}
              />
            ) : (
              <EmptyState title="执行后在这里查看结果。" />
            )}
          </>
        )}
      </AppPage>
    </div>
  );
}

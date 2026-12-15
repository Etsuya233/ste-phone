import { NavigationStack } from "../../../frontend/foundation/navigation-stack.tsx";
import type { Navigation } from "../../../frontend/foundation/navigation-stack.tsx";
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import type { DatabaseWorkspace } from "../database-workspace.ts";
import { DatabaseResults, TablePreview } from "./table-preview.tsx";
import { Button } from "../../../frontend/foundation/button.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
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
      <Page
        className="database-page"
        navBar={
          <NavBar
            title={route.object ? "对象结构" : "Fake DBeaver"}
            back={{
              label: route.object !== null ? "数据库" : "主屏幕",
              onClick: () =>
                route.object !== null
                  ? (() => {
                      database.edit({ selected: null });
                      navigation.pop();
                    })()
                  : onHome(),
            }}
            right={
              <Button
                disabled={state.status === "loading" || !state.context.available}
                onClick={() => void database.load(true).catch(() => {})}
              >
                刷新
              </Button>
            }
          />
        }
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
            <div className="database-tabs">
              <SegmentedControl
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
            </div>
          </>
        )}
        <div className="database-notices" aria-live="polite">
          {state.context.message ? <p>{state.context.message}</p> : null}
          {state.error ? (
            <p role="alert" className="database-error">
              {state.error}
            </p>
          ) : null}
          {state.stale ? <p>来源已有更新；现有结果已过期，重新执行可读取当前已提交资料。</p> : null}
        </div>
        {tab === "objects" ? (
          route.object ? (
            selected ? (
              <>
                <GroupedList title={selected.name} description={selected.description}>
                  <ListCell
                    title={selected.kind === "view" ? "标准视图" : "数据表"}
                    value={`${selected.columns.length} 列`}
                  />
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
                      subtitle={`${column.description}${column.sourceFieldId ? ` · 字段 ID=${column.sourceFieldId}` : ""}${column.reference ? ` · → ${column.reference.table}.${column.reference.column}${column.reference.multiple ? "（多值）" : ""}` : ""}`}
                    />
                  ))}
                </GroupedList>
                {selected.select ? (
                  <GroupedList title="视图 SQL">
                    <pre className="database-definition">{selected.select}</pre>
                  </GroupedList>
                ) : null}
              </>
            ) : (
              <p className="database-empty">
                该对象已从当前数据库移除或暂不可用，可返回数据库列表继续浏览。
              </p>
            )
          ) : (
            <>
              <div className="database-search">
                <input
                  type="search"
                  aria-label="搜索数据库对象"
                  placeholder="搜索表、视图或说明"
                  value={editor.search}
                  onChange={(event) => database.edit({ search: event.target.value })}
                />
              </div>
              <GroupedList
                title={`对象 · ${matches?.length ?? 0}`}
                description="src_ 映射公开业务表，phone_ 提供标准视图与映射能力。"
              >
                {matches?.map((object) => (
                  <ListCell
                    key={object.name}
                    title={object.name}
                    value={object.kind === "view" ? "VIEW" : "TABLE"}
                    subtitle={object.description}
                    onClick={() => {
                      database.edit({ selected: object.name });
                      navigation.push({ object: object.name });
                    }}
                  />
                ))}
                {matches?.length === 0 && <p className="database-empty">未找到匹配的表或视图。</p>}
                {!state.schema ? (
                  <p className="database-empty">
                    {state.status === "loading"
                      ? "正在连接 Memory 并注册查询视图…"
                      : "读取来源后查看数据库结构。"}
                  </p>
                ) : null}
              </GroupedList>
              {state.schema ? (
                <GroupedList title="持久身份">
                  <ListCell title="来源" subtitle={state.schema.sourceId} />
                  <ListCell title="范围" subtitle={state.schema.scopeId} />
                </GroupedList>
              ) : null}
            </>
          )
        ) : (
          <>
            <div className="database-query">
              <label htmlFor="phone-sql-editor">SQL 编辑器</label>
              <textarea
                id="phone-sql-editor"
                aria-label="SQL 编辑器"
                spellCheck={false}
                value={editor.sql}
                onChange={(event) => database.edit({ sql: event.target.value })}
              />
              <div className="database-query-actions">
                <span>单条只读 · 最多 200 行 · 750 ms</span>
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
            {editor.queryError ? (
              <p role="alert" className="database-query-error">
                {editor.queryError}
              </p>
            ) : null}
            {editor.result ? (
              <DatabaseResults result={editor.result} stale={editor.resultStale} />
            ) : (
              <p className="database-empty">执行后在这里查看结果。</p>
            )}
          </>
        )}
      </Page>
    </div>
  );
}

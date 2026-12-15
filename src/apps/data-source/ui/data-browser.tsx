import { useState } from "react";
import { Button } from "../../../frontend/foundation/button.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
import { catalogSections, personLinks, tableTitle } from "../display-records.ts";
import type { BrowseTable } from "../public.ts";
import type { DataPageProps, Route } from "./data-source-app.tsx";
import { DataNotices, SourceInfo, type RequestStatus } from "./data-source-status.tsx";
import { CategoryTitle, RecordList } from "./data-record-list.tsx";
import { useDataRead } from "./use-data-read.ts";

interface BrowserProps extends DataPageProps {
  route: Extract<Route, { page: "browse" }>;
  catalog: RequestStatus;
  onHome(): void;
}

export function DataBrowser(props: BrowserProps) {
  const { table, characterId } = props.route;
  const { source, state, navigation, catalog, tables } = props;
  const [search, setSearch] = useState("");
  const [refreshError, setRefreshError] = useState<string>();
  const [refreshing, setRefreshing] = useState(false);
  const query = search.trim();
  const category = tables.find((item) => item.key === table);
  const title = table ? tableTitle(tables, table) : "资料";
  async function refresh() {
    setRefreshing(true);
    setRefreshError(undefined);
    try {
      await source.refresh(state.context);
    } catch (cause) {
      setRefreshError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setRefreshing(false);
    }
  }
  return (
    <Page
      className="data-page"
      navBar={
        <NavBar
          title={title}
          back={
            table
              ? { label: characterId ? "人物" : "资料", onClick: navigation.pop }
              : { label: "主屏幕", onClick: props.onHome }
          }
          right={
            <Button
              disabled={!state.context.available || refreshing || catalog.loading}
              onClick={() => void refresh()}
            >
              刷新
            </Button>
          }
        />
      }
    >
      <DataNotices state={state} status={catalog} />
      {refreshError && (
        <p role="alert" className="data-notices data-error">
          {refreshError}
        </p>
      )}
      {tables.length > 0 && (
        <div className="data-search">
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <circle cx="10" cy="10" r="7" />
            <path d="m15 15 6 6" />
          </svg>
          <input
            type="search"
            aria-label={table ? "搜索" + title : "搜索全部资料"}
            placeholder={table ? "搜索名称或正文" : "搜索全部资料"}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      )}
      {category?.error && <p className="data-notices data-error">{category.error}</p>}
      {characterId && table && (
        <CharacterHeading source={source} state={state} id={characterId} table={table} />
      )}
      {table || query ? (
        <RecordList
          {...props}
          key={query}
          query={query}
          table={table}
          characterId={characterId}
          onSelect={(entry) =>
            navigation.push({ page: "detail", table: entry.table, id: entry.id, back: title })
          }
        />
      ) : (
        <>
          {tables.length > 0 && <Catalog {...props} />}
          <SourceInfo state={state} status={catalog} />
        </>
      )}
    </Page>
  );
}

function CharacterHeading({
  source,
  state,
  id,
  table,
}: Pick<DataPageProps, "source" | "state"> & { id: string; table: string }) {
  const person = useDataRead(state, () => source.readCharacters(state.context, [id]));
  if (person.error || person.value?.length === 0) {
    return <p className="data-notices data-error">{person.error ?? "人物已从当前资料中移除。"}</p>;
  }
  return (
    person.value && (
      <h2 className="data-title">
        {person.value[0]!.name} · {personLinks.get(table)}
      </h2>
    )
  );
}

function Catalog(props: DataPageProps) {
  const { tables, navigation } = props;
  const world = tables.find((table) => table.key === "story_state");
  function row(table: BrowseTable) {
    const title = <CategoryTitle name={table.key} label={tableTitle(tables, table.key)} />;
    if (table.count === null) {
      return <ListCell key={table.key} title={title} subtitle={table.error} value="不可用" />;
    }
    return (
      <ListCell
        key={table.key}
        title={title}
        value={String(table.count)}
        subtitle={table.error}
        onClick={() => navigation.push({ page: "browse", table: table.key })}
      />
    );
  }
  return (
    <>
      {world && (
        <GroupedList title={world.count === 1 && !world.error ? "世界状态" : undefined}>
          {world.count === 1 && !world.error ? <WorldOverview {...props} /> : row(world)}
        </GroupedList>
      )}
      {catalogSections(tables).map(
        (section) =>
          section.tables.length > 0 && (
            <GroupedList key={section.title} title={section.title}>
              {section.showContext && (
                <ListCell
                  title={<CategoryTitle name="story" label="剧情前情" />}
                  onClick={() => navigation.push({ page: "summary" })}
                />
              )}
              {section.tables.map(row)}
            </GroupedList>
          ),
      )}
    </>
  );
}

function WorldOverview({ source, state, navigation }: DataPageProps) {
  const { value, loading, error } = useDataRead(state, () => source.readWorldState(state.context));
  const world = value?.[0];
  return (
    <ListCell
      title={<CategoryTitle name="story_state" label={world?.worldTime ?? "世界状态"} />}
      subtitle={
        error ??
        (loading ? "读取中…" : [world?.location, world?.weather].filter(Boolean).join(" · "))
      }
      onClick={() =>
        navigation.push(
          world
            ? { page: "detail", table: "story_state", id: world.id, back: "资料" }
            : { page: "browse", table: "story_state" },
        )
      }
    />
  );
}

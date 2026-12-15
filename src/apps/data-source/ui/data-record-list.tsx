import { useEffect, useState } from "react";
import { Button } from "../../../frontend/foundation/button.tsx";
import { ProfileAvatar } from "../../../frontend/images/profile-avatar.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import type { BrowsePage, BrowseRecord } from "../public.ts";
import { displayFields, tableTitle } from "../display-records.ts";
import type { DataPageProps } from "./data-source-app.tsx";

const icons = new Map(
  Object.entries({
    characters: "M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 1 0 0 9 M4 21a8 7 0 0 1 16 0Z",
    relationships:
      "M9 12a4 4 0 1 0 0-8 4 4 0 1 0 0 8 M2 20a7 6 0 0 1 14 0Z M16 4a4 4 0 1 1 0 8 M17 14q5 1 5 6h-3",
    locations: "M12 22Q4 14 4 10a8 8 0 0 1 16 0q0 4-8 12Z M12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
    chronicle: "M5 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5z M3 8h4 M3 16h4 M10 8h5 M10 12h4",
    items: "m12 2 9 5v10l-9 5-9-5V7Z M3 7l9 5 9-5 M12 12v10 M8 5l9 5",
    story: "M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14",
    story_state: "M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0 M12 6v6l4 2",
    important_events:
      "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2 M7 3v4 M17 3v4 M3 10h18 M9 15l2 2 4-4",
    plot_summaries: "M8 17V3H20V17Z M4 7v14h12 M11 7h6 M11 11h5",
    plot_recap: "M5 4h14v17l-7-5-7 5Z M9 8h6 M9 11h4",
    information_gap: "M2 12q10-16 20 0-10 16-20 0Z M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0",
  }),
);

export function CategoryTitle({ name, label }: { name: string; label: string }) {
  return (
    <span className="data-category">
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path d={icons.get(name) ?? "M3 4h18v16H3Z M3 9h18 M3 14h18 M10 9v11"} />
      </svg>
      {label}
    </span>
  );
}

interface RecordListProps extends DataPageProps {
  table?: string;
  characterId?: string;
  query: string;
  onSelect(item: BrowseRecord): void;
}

interface PageState {
  page?: BrowsePage;
  error?: string;
  offset: number;
  revision?: number;
  characterRevision?: number;
}

/** 搜索词变化由父级重建列表；资料变更从第一页重新读，禁止两次修订的结果拼在一起。 */
function usePages({ source, state, query, table, characterId, navigation }: RecordListProps) {
  const [list, setList] = useState<PageState>({ offset: 0 });
  const [requested, setRequested] = useState(0);
  const { revision, characterRevision } = state;
  const { available } = state.context;
  const changed = list.revision !== revision || list.characterRevision !== characterRevision;
  const offset = changed ? 0 : requested;
  // 详情页覆盖列表时暂停后台搜索。返回原列表时保留已加载页，版本变更才重读。
  const pending = navigation.current && available && (changed || offset !== list.offset);
  useEffect(() => {
    if (!pending) {
      return;
    }
    const controller = new AbortController();
    const timeout = setTimeout(
      async () => {
        try {
          const page = await source.browse({
            ...state.context,
            table,
            query,
            characterId,
            offset,
            limit: 30,
            signal: controller.signal,
          });
          if (!controller.signal.aborted) {
            setList((old) => ({
              page:
                offset && old.page
                  ? { ...page, records: [...old.page.records, ...page.records] }
                  : page,
              revision,
              characterRevision,
              offset,
            }));
            setRequested(offset);
          }
        } catch (cause) {
          if (!controller.signal.aborted) {
            setList((old) => ({
              ...old,
              error: cause instanceof Error ? cause.message : String(cause),
            }));
          }
        }
      },
      query && offset === 0 ? 180 : 0,
    );
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [source, pending, revision, characterRevision, table, characterId, query, offset]);
  return {
    list,
    setRequested,
    loading: pending && !list.error,
  };
}

export function RecordList(props: RecordListProps) {
  const { table, query, onSelect, tables, state } = props;
  const { list, loading, setRequested } = usePages(props);
  const groups = new Map<string, BrowseRecord[]>();
  for (const entry of list.page?.records ?? []) {
    const records = groups.get(entry.table);
    if (records) {
      records.push(entry);
    } else {
      groups.set(entry.table, [entry]);
    }
  }
  return (
    <>
      {list.error && (
        <p className="data-error data-notices" role="alert">
          {list.error}
          {list.page && "，当前列表为上次读取结果。"}
        </p>
      )}
      {!groups.size && list.page && !loading && !list.error && (
        <p className="data-empty" role="status">
          {query ? "没有匹配的资料" : "这个分类还没有资料"}
        </p>
      )}
      {Array.from(groups, ([key, records]) => (
        <GroupedList
          key={key}
          title={!table ? tableTitle(tables, key) : undefined}
          description={
            table === "chronicle" ? "按记录创建时间排列，不代表剧情发生顺序。" : undefined
          }
        >
          {records.map((entry) => (
            <ListCell
              key={entry.id}
              title={
                <span className="data-record">
                  {entry.person && (
                    <ProfileAvatar
                      className="data-character-avatar"
                      path={entry.person.avatar?.imagePath}
                    >
                      {entry.title.slice(0, 1)}
                    </ProfileAvatar>
                  )}
                  <span>
                    <strong>{entry.title}</strong>
                    <span className="ios-cell-subtitle">
                      {displayFields(entry)
                        .map((field) => field.value)
                        .join(" · ")}
                    </span>
                  </span>
                </span>
              }
              onClick={() => onSelect(entry)}
            />
          ))}
        </GroupedList>
      ))}
      {loading && (
        <p className="data-empty" role="status">
          读取中…
        </p>
      )}
      {list.page?.nextOffset != null && !list.error && !loading && state.context.available && (
        <Button className="data-more" onClick={() => setRequested(list.page!.nextOffset!)}>
          加载更多
        </Button>
      )}
    </>
  );
}

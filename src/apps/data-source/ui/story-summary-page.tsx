import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
import type { DataPageProps } from "./data-source-app.tsx";
import { DataNotices } from "./data-source-status.tsx";
import { useDataRead } from "./use-data-read.ts";

export function StorySummaryPage({ source, state, navigation }: DataPageProps) {
  const result = useDataRead(state, () => source.readStoryContext(state.context));
  const story = result.value;
  const sections = story && [
    {
      table: "plot_summaries",
      label: story.recap ? "未覆盖的剧情总结" : "剧情总结",
      entries: story.summaries,
    },
    { table: "chronicle", label: "未总结的纪要", entries: story.chronicles },
  ];
  const open = (table: string, id: string) =>
    navigation.push({ page: "detail", table, id, back: "剧情前情" });
  return (
    <Page
      className="data-page"
      navBar={<NavBar title="剧情前情" back={{ label: "资料", onClick: navigation.pop }} />}
    >
      <DataNotices state={state} status={result} />
      {story && !story.recapAvailable && (
        <p className="data-notices">此空间未提供前情提要，按完整剧情总结回顾。</p>
      )}
      {story?.recap && (
        <GroupedList title="前情提要">
          <ListCell
            title={<span className="data-story">{story.recap.content}</span>}
            onClick={() => open("plot_recap", story.recap!.id)}
          />
        </GroupedList>
      )}
      {sections?.map(
        ({ table, label, entries }) =>
          entries.length > 0 && (
            <GroupedList title={label + " · " + entries.length} key={table}>
              {entries.map((entry) => {
                const time = [entry.startTime, entry.endTime].filter(Boolean).join(" — ");
                return (
                  <ListCell
                    key={entry.id}
                    title={
                      <span className="data-story">
                        <strong>{entry.title}</strong>
                        {time && <small>{time}</small>}
                        {entry.content}
                      </span>
                    }
                    onClick={() => open(table, entry.id)}
                  />
                );
              })}
            </GroupedList>
          ),
      )}
      {story && !story.recap && !story.summaries.length && !story.chronicles.length && (
        <p className="data-empty">还没有剧情总结或未总结纪要。</p>
      )}
    </Page>
  );
}

import { ProfileAvatar } from "../../../frontend/images/profile-avatar.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import type { PhoneBackground } from "../public.ts";
import {
  categoryNames,
  displayRecords,
  type Category,
  type DisplayRecord,
} from "../display-records.ts";

export const categories: Category[] = ["characters", "chronicles", "items"];
export function CategoryTitle({ name }: { name: Category | "summary" }) {
  const paths = {
    characters: "M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 1 0 0 9 M4 21a8 7 0 0 1 16 0Z",
    chronicles: "M5 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5z M3 8h4 M3 16h4 M10 8h5 M10 12h4",
    items: "m12 2 9 5v10l-9 5-9-5V7Z M3 7l9 5 9-5 M12 12v10 M8 5l9 5",
    summary: "M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14",
  };
  return (
    <span className="data-category">
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path d={paths[name]} />
      </svg>
      {name === "summary" ? "剧情总结" : categoryNames[name]}
    </span>
  );
}

export function RecordList({
  data,
  category,
  query,
  onSelect,
}: {
  data: PhoneBackground;
  category?: Category;
  query: string;
  onSelect(item: DisplayRecord): void;
}) {
  const groups = (category ? [category] : categories)
    .map((key) => ({
      key,
      entries: displayRecords(data, key).filter(
        (entry) => !query || `${entry.title}\n${entry.text}`.toLocaleLowerCase().includes(query),
      ),
    }))
    .filter((group) => group.entries.length > 0);
  if (!groups.length) {
    return (
      <p className="data-empty" role="status">
        {query ? "没有匹配的资料" : "这个分类还没有资料"}
      </p>
    );
  }
  return (
    <>
      {groups.map(({ key, entries }) => (
        <GroupedList
          key={key}
          title={categoryNames[key] + " · " + entries.length}
          description={
            category === "chronicles" ? "按记录创建时间排列，不代表剧情发生顺序。" : undefined
          }
        >
          {entries.map((entry) => (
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
                      {entry.fields.map((field) => field.value).join(" · ")}
                    </span>
                  </span>
                </span>
              }
              onClick={() => onSelect(entry)}
            />
          ))}
        </GroupedList>
      ))}
    </>
  );
}

import {
  EmptyState,
  GroupedList,
  ListCell,
  SearchField,
} from "../../../frontend/foundation/foundation.tsx";
import { useState, useMemo } from "react";
import { diaryAuthorLabels, diaryBookTitle, readDiaryBooks } from "../diary-books.ts";
import { DiaryPage, type DiaryPageProps } from "./diary-page.tsx";
import { DiaryAvatar } from "./diary-paper.tsx";

export function DiaryDirectory({ state, navigation }: DiaryPageProps) {
  const [query, setQuery] = useState("");
  const { books, labels } = useMemo(() => {
    const books = readDiaryBooks(state.authors, state.data.entries);
    const authors = books.flatMap((book) => (book.author ? [book.author] : []));
    return { books, labels: diaryAuthorLabels(authors) };
  }, [state.authors, state.data.entries]);
  const search = query.trim().toLocaleLowerCase();
  const matches = books.filter((book) =>
    [diaryBookTitle(book), labels.get(book.key), book.author?.id].some((value) =>
      value?.toLocaleLowerCase().includes(search),
    ),
  );
  return (
    <DiaryPage state={state} title="日记目录" backLabel="书架" onBack={navigation.pop}>
      <div className="diary-directory">
        <SearchField label="搜索作者" value={query} onChange={setQuery} />
        {matches.length ? (
          <GroupedList>
            {matches.map((book) => (
              <ListCell
                key={book.key}
                title={labels.get(book.key) ?? book.name}
                leading={
                  <DiaryAvatar
                    path={book.author?.avatar?.imagePath}
                    name={book.author?.name ?? "众"}
                    size="medium"
                  />
                }
                subtitle={book.unavailable ? "资料不可用，仅可阅读" : undefined}
                value={book.entries.length + " 页"}
                onClick={() => navigation.push({ page: "book", bookKey: book.key })}
              />
            ))}
          </GroupedList>
        ) : (
          <EmptyState title="没有找到这位作者">换个名字试试。</EmptyState>
        )}
      </div>
    </DiaryPage>
  );
}

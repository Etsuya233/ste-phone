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
        <input
          type="search"
          placeholder="搜索作者"
          aria-label="搜索作者"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {matches.length ? (
          <ul>
            {matches.map((book) => (
              <li key={book.key}>
                <button
                  type="button"
                  onClick={() => navigation.push({ page: "book", bookKey: book.key })}
                >
                  <DiaryAvatar
                    path={book.author?.avatar?.imagePath}
                    name={book.author?.name ?? "众"}
                    size="medium"
                  />
                  <span>
                    {labels.get(book.key) ?? book.name}
                    {book.unavailable && <small>资料不可用，仅可阅读</small>}
                  </span>
                  <span>{book.entries.length} 页</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="diary-message" role="status">
            没有找到这位作者，换个名字试试。
          </p>
        )}
      </div>
    </DiaryPage>
  );
}

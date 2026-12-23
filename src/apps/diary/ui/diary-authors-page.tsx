import {
  Button,
  EmptyState,
  GroupedList,
  RadioCell,
} from "../../../frontend/foundation/foundation.tsx";
import { useEffect, useState } from "react";
import { isDiaryRunning } from "../diary.ts";
import {
  diaryProfileDetails,
  sameDiaryAuthor,
  diaryAuthorKey,
  diaryAuthorLabels,
} from "../diary-books.ts";
import { DiaryPage, type DiaryPageProps } from "./diary-page.tsx";
import { DiaryAvatar } from "./diary-paper.tsx";

export function DiaryAuthorsPage({ diary, state, navigation }: DiaryPageProps) {
  const [error, setError] = useState<string | null>(null);
  const labels = diaryAuthorLabels(state.authors);
  const busy = state.preparing || isDiaryRunning(state.generation);

  useEffect(() => {
    if (navigation.current) {
      void diary.prepare();
    }
  }, [diary, navigation.current]);

  async function selectAuthor(id: string) {
    setError(null);
    try {
      await diary.selectAuthor(id);
      navigation.pop();
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  return (
    <DiaryPage
      state={state}
      title="谁来执笔"
      backLabel="返回"
      onBack={navigation.pop}
      error={error}
      right={
        <Button disabled={busy} onClick={() => void diary.prepare()}>
          刷新
        </Button>
      }
    >
      <div className="diary-authors">
        <p className="diary-authors-intro">选一位人物，用 TA 的第一人称写下这个世界的日常。</p>

        {state.authors.length ? (
          <div className="diary-author-list" role="radiogroup" aria-label="日记作者">
            <GroupedList>
              {state.authors.map((author) => {
                const selected = sameDiaryAuthor(state.data.author, author);
                return (
                  <RadioCell
                    key={author.id}
                    title={author.name}
                    label={labels.get(diaryAuthorKey(author))}
                    subtitle={diaryProfileDetails(author).join(" · ") || author.id}
                    leading={
                      <DiaryAvatar
                        path={author.avatar?.imagePath}
                        name={author.name}
                        size="medium"
                      />
                    }
                    accessory={
                      selected ? <span className="diary-author-current">正在执笔</span> : undefined
                    }
                    name="diary-author"
                    checked={selected}
                    disabled={busy}
                    onSelect={() => void selectAuthor(author.id)}
                  />
                );
              })}
            </GroupedList>
          </div>
        ) : null}

        {state.preparing ? <p className="diary-message">正在读取人物…</p> : null}
        {!state.authors.length && !state.preparing ? (
          <EmptyState title="当前资料中没有可选人物。" />
        ) : null}
        <p className="diary-authors-note">切换作者只影响下一次落笔，旧日记会保留当时的署名。</p>
      </div>
    </DiaryPage>
  );
}

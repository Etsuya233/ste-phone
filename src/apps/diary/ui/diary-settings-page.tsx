import { Switch } from "../../../frontend/foundation/switch.tsx";
import { useState } from "react";
import type { DiarySnapshot } from "../diary.ts";
import { diaryAuthorKey, sameDiaryAuthor, type DiaryBookAuthor } from "../diary-books.ts";
import type { DiaryService } from "../diary-service.ts";
import { Button } from "../../../frontend/foundation/button.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { TextField } from "../../../frontend/foundation/text-field.tsx";
import { DiaryPage, type DiaryPageProps } from "./diary-page.tsx";

export function DiarySettingsPage({ diary, state, navigation }: DiaryPageProps) {
  return (
    <DiaryPage state={state} title="写作设置" onBack={navigation.pop} backLabel="返回">
      <div className="diary-settings">
        <p className="diary-settings-intro">
          这些参数只影响下一次落笔，已经收进日记本的页面不会被改写。
        </p>
        <GenerationSettings diary={diary} state={state} onBack={navigation.pop} />
      </div>
    </DiaryPage>
  );
}

function AutomaticAuthors({
  state,
  selected,
  onChange,
  disabled,
}: {
  state: DiarySnapshot;
  selected: readonly DiaryBookAuthor[];
  onChange: (authors: readonly DiaryBookAuthor[]) => void;
  disabled: boolean;
}) {
  const missing = (state.data.automation ?? []).filter(
    (item) => !state.authors.some((author) => sameDiaryAuthor(author, item.author)),
  );
  const options: { author: DiaryBookAuthor; label: string }[] = state.authors.map((author) => {
    const sameName = state.authors.some((other) => other !== author && other.name === author.name);
    const detail = author.profileText
      .split("\n")
      .map((line) => line.replace(/^[^：]+：/, ""))
      .find((value) => value && value !== author.name);
    const hint = detail ? detail.slice(0, 12) + (detail.length > 12 ? "…" : "") : author.id;
    return { author, label: sameName ? author.name + " · " + hint : author.name };
  });
  for (const { author } of missing) {
    options.push({ author, label: author.name + "（资料不可用）" });
  }
  return (
    <GroupedList
      title="自动日记"
      description="只记录开启后的新纪要。剧情时间到 22 点，有新经历的作者会用默认模型写一篇，错过则跨天补写。"
    >
      {options.map(({ author, label }) => (
        <Switch
          key={diaryAuthorKey(author)}
          label={label}
          disabled={disabled}
          checked={selected.some((item) => sameDiaryAuthor(item, author))}
          onCheckedChange={(checked) =>
            onChange(
              checked
                ? [...selected, author]
                : selected.filter((item) => !sameDiaryAuthor(item, author)),
            )
          }
        />
      ))}
      {!state.authors.length && !missing.length && (
        <p className="diary-message">{state.preparing ? "正在读取作者…" : "当前没有可用的作者"}</p>
      )}
    </GroupedList>
  );
}

function GenerationSettings({
  diary,
  state,
  onBack,
}: {
  diary: DiaryService;
  state: DiarySnapshot;
  onBack: () => void;
}) {
  const settings = state.data.settings;
  const [selected, setSelected] = useState<readonly DiaryBookAuthor[]>(
    () => state.data.automation?.map((item) => item.author) ?? [],
  );
  const [timeout, setTimeout] = useState(String(settings.timeoutSeconds));
  const [autoGenerateImage, setAutoGenerateImage] = useState(settings.autoGenerateImage ?? false);
  const [tokens, setTokens] = useState(String(settings.maxTokens));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await diary.saveSettings(
        {
          timeoutSeconds: Number(timeout),
          maxTokens: Number(tokens),
          autoGenerateImage,
        },
        selected,
      );
      onBack();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(event) => void save(event)}>
      <GroupedList
        title="模型生成"
        description="篇幅由人物和材料自然发挥，输出上限只约束模型请求。"
      >
        <TextField
          label="总超时（秒）"
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          required
          value={timeout}
          onChange={(event) => setTimeout(event.target.value)}
        />
        <TextField
          label="输出上限（token）"
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          required
          value={tokens}
          onChange={(event) => setTokens(event.target.value)}
        />
      </GroupedList>
      <GroupedList title="日记配图" description="正文保存后，自动用这一页的描述生成配图。">
        <Switch
          label="自动生成配图"
          checked={autoGenerateImage}
          onCheckedChange={setAutoGenerateImage}
          disabled={saving}
        />
      </GroupedList>
      <AutomaticAuthors
        state={state}
        selected={selected}
        onChange={setSelected}
        disabled={saving}
      />
      {state.automationError && (
        <Button onClick={() => diary.retryAutomation()} disabled={saving}>
          重试自动日记
        </Button>
      )}
      {error ? (
        <p className="diary-message diary-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="diary-write-actions">
        <Button type="submit" variant="filled" disabled={saving}>
          {saving ? "正在保存…" : "保存设置"}
        </Button>
      </div>
    </form>
  );
}

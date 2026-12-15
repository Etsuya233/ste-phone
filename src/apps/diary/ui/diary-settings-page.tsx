import { Switch } from "../../../frontend/foundation/switch.tsx";
import { useState } from "react";
import type { DiarySnapshot } from "../diary.ts";
import {
  diaryAuthorLabels,
  diaryAuthorKey,
  sameDiaryAuthor,
  type DiaryBookAuthor,
} from "../diary-books.ts";
import { Alert } from "../../../frontend/foundation/alert.tsx";
import { Button } from "../../../frontend/foundation/button.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { TextField } from "../../../frontend/foundation/text-field.tsx";
import { DiaryPage, type DiaryPageProps } from "./diary-page.tsx";

export function DiarySettingsPage({ diary, state, navigation }: DiaryPageProps) {
  const settings = state.data.settings;
  const [selected, setSelected] = useState<readonly DiaryBookAuthor[]>(
    () => state.data.automation?.map((item) => item.author) ?? [],
  );
  const [timeout, setTimeout] = useState(String(settings.timeoutSeconds));
  const [autoGenerateImage, setAutoGenerateImage] = useState(settings.autoGenerateImage ?? false);
  const [tokens, setTokens] = useState(String(settings.maxTokens));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [discard, setDiscard] = useState(false);
  const automation = state.data.automation ?? [];
  const removed = automation.filter(
    ({ author }) => !selected.some((item) => sameDiaryAuthor(item, author)),
  );
  const dirty =
    removed.length > 0 ||
    selected.length !== automation.length ||
    timeout !== String(settings.timeoutSeconds) ||
    tokens !== String(settings.maxTokens) ||
    autoGenerateImage !== (settings.autoGenerateImage ?? false);

  function back() {
    if (dirty) {
      setDiscard(true);
    } else {
      navigation.pop();
    }
  }
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !dirty) {
      return;
    }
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
      navigation.pop();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <form onSubmit={(event) => void save(event)}>
        <DiaryPage
          state={state}
          title="写作设置"
          onBack={back}
          backDisabled={saving}
          backLabel="返回"
          inert={discard || !!error}
          right={
            <Button type="submit" disabled={saving || !dirty}>
              {saving ? "保存中" : "保存"}
            </Button>
          }
        >
          <div className="diary-settings">
            {removed.length > 0 && (
              <p className="diary-settings-intro" role="status">
                保存后将清除{removed.map((item) => item.author.name).join("、")}
                的自动写作进度。已有日记会保留。
              </p>
            )}
            <GenerationLimits
              timeout={timeout}
              tokens={tokens}
              saving={saving}
              onTimeout={setTimeout}
              onTokens={setTokens}
            />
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
          </div>
        </DiaryPage>
      </form>
      {discard && (
        <Alert
          title="舍弃未保存的设置？"
          active={navigation.current}
          onDismiss={() => setDiscard(false)}
          actions={[
            { label: "继续编辑", primary: true, onClick: () => setDiscard(false) },
            { label: "舍弃", destructive: true, onClick: navigation.pop },
          ]}
        >
          返回书架后，本次修改将丢失。
        </Alert>
      )}
      {error && (
        <Alert
          title="设置保存失败"
          active={navigation.current}
          onDismiss={() => setError(null)}
          actions={[{ label: "好", primary: true, onClick: () => setError(null) }]}
        >
          {error}
        </Alert>
      )}
    </>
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
  const authors = [...state.authors, ...missing.map((item) => item.author)];
  const labels = diaryAuthorLabels(authors);
  return (
    <GroupedList
      title="自动日记"
      description="只记录开启后的新纪要。剧情时间到 22 点，有新经历的作者会用默认模型写一篇，错过则跨天补写。关闭并保存会清除该作者的写作进度，已写的日记会保留。"
    >
      {authors.map((author) => (
        <Switch
          key={diaryAuthorKey(author)}
          label={
            labels.get(diaryAuthorKey(author))! +
            (missing.some((item) => sameDiaryAuthor(item.author, author)) ? "（资料不可用）" : "")
          }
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
function GenerationLimits({
  timeout,
  tokens,
  saving,
  onTimeout,
  onTokens,
}: {
  timeout: string;
  tokens: string;
  saving: boolean;
  onTimeout: (value: string) => void;
  onTokens: (value: string) => void;
}) {
  return (
    <GroupedList title="模型生成" description="篇幅由人物和材料自然发挥，输出上限只约束模型请求。">
      <TextField
        label="总超时（秒）"
        type="number"
        inputMode="numeric"
        min={1}
        step={1}
        disabled={saving}
        required
        value={timeout}
        onChange={(event) => onTimeout(event.target.value)}
      />
      <TextField
        label="输出上限（token）"
        type="number"
        inputMode="numeric"
        min={1}
        step={1}
        disabled={saving}
        required
        value={tokens}
        onChange={(event) => onTokens(event.target.value)}
      />
    </GroupedList>
  );
}

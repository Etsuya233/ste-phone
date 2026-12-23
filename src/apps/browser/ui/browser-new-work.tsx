import { Toolbar } from "../../../frontend/foundation/toolbar.tsx";
import { useEffect, useId, useState } from "react";
import {
  Notice,
  EmptyState,
  Button,
  AppPage,
  GroupedList,
  RadioCell,
} from "../../../frontend/foundation/foundation.tsx";
import type { BrowserAuthor } from "../browser-authors.ts";
import type { BrowserService } from "../browser-service.ts";
import { BrowserGlobeIcon } from "./browser-icons.tsx";

const profileKey =
  /^(?:name|personality|background|current_status|aliases|age|gender|occupation|appearance|relationship|summary|姓名|性格|背景|现状|别名|年龄|性别|职业|外貌|关系|简介)\s*[：:]\s*/i;

/** Memory 的人物资料常按字段逐行返回；省略标题重复的姓名，只留可比较的摘要。 */
function profileSummary(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !/^(?:name|姓名)\s*[：:]/i.test(line))
    .map((line) => line.replace(profileKey, ""))
    .filter(Boolean)
    .join(" · ");
}

export function BrowserNewWork({
  service,
  authorRevision,
  onBack,
  onCreate,
}: {
  service: BrowserService;
  authorRevision: number;
  onBack: () => void;
  onCreate: (id: string) => void;
}) {
  const groupName = useId();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ authors: BrowserAuthor[] } | { error: string } | null>(
    null,
  );
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    setResult(null);
    service.readAuthors().then(
      (authors) => {
        if (current) {
          setResult({ authors });
        }
      },
      (cause: Error) => {
        if (current) {
          setResult({ error: cause.message });
        }
      },
    );
    return () => {
      current = false;
    };
  }, [service, attempt]);
  const authors = result && "authors" in result ? result.authors : [];
  const author = authors.find((candidate) => candidate.id === selected) ?? null;
  return (
    <AppPage
      className="browser-page browser-new-page"
      largeTitle="新建网页"
      title="新建网页"
      back={{ label: "作品", onClick: onBack }}
      footer={
        <Toolbar variant="action" className="browser-new-footer">
          <Button
            variant="filled"
            disabled={!author}
            onClick={() => {
              if (!author) {
                return;
              }
              try {
                onCreate(
                  service.create(
                    {
                      sourceId: author.sourceId,
                      scopeId: author.scopeId,
                      id: author.id,
                      name: author.name,
                    },
                    authorRevision,
                  ),
                );
              } catch (cause) {
                setError((cause as Error).message);
              }
            }}
          >
            开始创作
          </Button>
        </Toolbar>
      }
    >
      <section className="browser-new">
        <header className="browser-new-head">
          <p className="browser-eyebrow">选择创作者</p>
          <h2>这一页由谁来写？</h2>
          <p>网页会以角色的视角生成，并保存在当前聊天。创建后先成为草稿，保存时留下版本。</p>
        </header>

        {error ? (
          <Notice tone="error" className="browser-alert">
            {error}
          </Notice>
        ) : null}

        {!result ? (
          <div className="browser-author-loading" role="status">
            <span className="browser-spinner" aria-hidden="true" />
            正在读取人物资料…
          </div>
        ) : "error" in result ? (
          <EmptyState title="无法读取人物资料" error retry={() => setAttempt((value) => value + 1)}>
            {result.error}
          </EmptyState>
        ) : authors.length ? (
          <GroupedList title="Memory 人物">
            {authors.map((candidate) => {
              const summary = profileSummary(candidate.profileText) || "Memory 资料中的人物";
              return (
                <RadioCell
                  key={candidate.id}
                  name={groupName}
                  title={candidate.name}
                  label={`${candidate.name}，${summary}`}
                  subtitle={summary}
                  leading={
                    <span className="browser-author-avatar" aria-hidden="true">
                      {candidate.name.trim().slice(0, 1) || "?"}
                    </span>
                  }
                  checked={selected === candidate.id}
                  onSelect={() => {
                    setSelected(candidate.id);
                    setError("");
                  }}
                />
              );
            })}
          </GroupedList>
        ) : (
          <EmptyState
            title="当前资料中没有人物"
            icon={<BrowserGlobeIcon className="browser-empty-glyph" />}
          >
            先在 Memory 中添加人物，再回来创作网页。
          </EmptyState>
        )}
      </section>
    </AppPage>
  );
}

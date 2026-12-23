import { useState } from "react";
import { Notice, EmptyState, Button, AppPage } from "../../../frontend/foundation/foundation.tsx";
import type { BrowserService, BrowserSnapshot } from "../browser-service.ts";
import type { WebsiteWork } from "../browser.ts";
import { BrowserHistoryIcon } from "./browser-icons.tsx";

function formatSavedAt(savedAt: string): string {
  return new Date(savedAt).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function BrowserVersions({
  work,
  snapshot,
  service,
  onBack,
}: {
  work: WebsiteWork;
  snapshot: BrowserSnapshot;
  service: BrowserService;
  onBack: () => void;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const [error, setError] = useState("");
  const generating = snapshot.generation?.workId === work.id;
  const busy = !!snapshot.saving || generating;
  const draft = snapshot.drafts.has(work.id);
  return (
    <AppPage
      className="browser-page browser-versions-page"
      largeTitle="版本历史"
      title="版本历史"
      back={{ label: "预览", onClick: onBack }}
      actions={
        generating
          ? {
              label: "停止创作",
              items: [{ label: "停止", icon: "stop", variant: "danger", onClick: service.stop }],
            }
          : undefined
      }
    >
      <section className="browser-versions">
        <p className="browser-versions-lead">恢复会保留创作对话，保存后才会生成新版本。</p>
        {draft && work.versions.length ? (
          <p className="browser-versions-note">恢复会覆盖当前草稿，可在继续编辑或保存前撤销。</p>
        ) : null}
        {busy ? (
          <p className="browser-versions-note" role="status">
            {generating ? "正在创作，完成或停止后可以恢复版本。" : "正在保存，完成后可以恢复版本。"}
          </p>
        ) : null}
        {error ? (
          <Notice tone="error" className="browser-alert">
            {error}
          </Notice>
        ) : null}

        {work.versions.length ? (
          <ul className="browser-version-list">
            {work.versions
              .map((version, index) => ({ version, index }))
              .reverse()
              .map(({ version, index }) => (
                <li key={index} className="browser-version-item">
                  <button
                    type="button"
                    className="browser-version"
                    aria-pressed={selected === index}
                    disabled={busy}
                    onClick={() => setSelected(selected === index ? null : index)}
                  >
                    <span className="browser-version-number">第 {index + 1} 版</span>
                    <span className="browser-version-copy">
                      <span className="browser-version-title">{version.title || "未命名作品"}</span>
                      <span className="browser-version-time">{formatSavedAt(version.savedAt)}</span>
                    </span>
                    {index === work.versions.length - 1 ? (
                      <span className="browser-version-latest">最新</span>
                    ) : null}
                  </button>
                  {selected === index ? (
                    <div className="browser-version-restore">
                      <VersionChanges work={work} version={version} draft={draft} />
                      <div className="browser-version-actions">
                        <Button onClick={() => setSelected(null)}>取消</Button>
                        <Button
                          variant="filled"
                          disabled={busy}
                          onClick={() => {
                            try {
                              service.restore(work.id, version);
                              onBack();
                            } catch (cause) {
                              setError((cause as Error).message);
                            }
                          }}
                        >
                          恢复到草稿
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </li>
              ))}
          </ul>
        ) : (
          <EmptyState
            title="还没有保存版本"
            icon={<BrowserHistoryIcon className="browser-empty-glyph" />}
          >
            在预览页保存一次后，这里会按时间保留快照。
          </EmptyState>
        )}
      </section>
    </AppPage>
  );
}

function VersionChanges({
  work,
  version,
  draft,
}: {
  work: WebsiteWork;
  version: WebsiteWork["versions"][number];
  draft: boolean;
}) {
  const changes = [
    work.title !== version.title && "作品标题",
    work.source.html !== version.source.html && "index.html",
    work.source.css !== version.source.css && "style.css",
    work.source.js !== version.source.js && "script.js",
  ].filter(Boolean);
  const target = draft ? "当前草稿" : "已保存作品";
  return (
    <p>
      {changes.length
        ? `与${target}不同的内容：${changes.join("、")}`
        : `标题和源码与${target}一致。`}
    </p>
  );
}

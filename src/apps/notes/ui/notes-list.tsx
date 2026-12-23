import { SearchField } from "../../../frontend/foundation/search-field.tsx";
import { EmptyState } from "../../../frontend/foundation/empty-state.tsx";
import { AppPage } from "../../../frontend/foundation/app-page.tsx";
import { Toolbar } from "../../../frontend/foundation/toolbar.tsx";
import { useState } from "react";
import { Button } from "../../../frontend/foundation/button.tsx";
import type { Navigation } from "../../../frontend/foundation/navigation-stack.tsx";
import {
  createNoteId,
  noteRoleKey,
  noteSummary,
  noteTitle,
  type NoteEntry,
  type NotesRole,
} from "../notes.ts";
import type { NotesRoute } from "./notes-app.tsx";
import {
  NotesChevronIcon,
  NotesPenIcon,
  NotesPlusIcon,
  NotesSearchIcon,
  NotesSparkleIcon,
} from "./notes-icons.tsx";
import { NotesRoleAvatar } from "./notes-role-avatar.tsx";

/** Recent notes read faster with a relative day; older notes keep an explicit calendar date. */
function formatNoteDate(value: string): string {
  const date = new Date(value);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return `今天 ${date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}`;
  }
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) {
    return "昨天";
  }
  return date.toLocaleDateString("zh-CN", {
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
    month: "long",
    day: "numeric",
  });
}

export function NotesLoadPage({
  error,
  onHome,
  onRetry,
}: {
  error: string | null;
  onHome: () => void;
  onRetry: () => void;
}) {
  return (
    <AppPage
      className="notes-page notes-load-page"
      title="备忘录"
      back={{ label: "主屏幕", onClick: onHome }}
    >
      <EmptyState
        icon={<NotesPenIcon />}
        title={error ?? "正在读取备忘录…"}
        error={!!error}
        retry={error ? onRetry : undefined}
      />
    </AppPage>
  );
}

export function NotesListPage({
  role,
  entries,
  navigation,
  onHome,
}: {
  role: NotesRole;
  entries: readonly NoteEntry[];
  navigation: Navigation<NotesRoute>;
  onHome: () => void;
}) {
  const [query, setQuery] = useState("");
  const roleKey = noteRoleKey(role);
  const search = query.trim().toLocaleLowerCase();
  const visibleEntries = entries
    .filter((entry) => noteRoleKey(entry.role) === roleKey)
    .filter(
      (entry) =>
        !search ||
        noteTitle(entry.blocks).toLocaleLowerCase().includes(search) ||
        entry.blocks.some(
          (block) => block.type === "paragraph" && block.text.toLocaleLowerCase().includes(search),
        ),
    )
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));

  function createNote() {
    navigation.push({
      page: "edit",
      draft: { id: createNoteId(), role, blocks: [], persisted: false },
    });
  }

  return (
    <AppPage
      className="notes-page notes-list-page"
      title="备忘录"
      largeTitle="备忘录"
      back={{ label: "主屏幕", onClick: onHome }}
      titleAccessory={
        <Button
          className="notes-role-pill"
          onClick={() => navigation.push({ page: "roles" })}
          aria-label={`切换角色，当前为${role.name}`}
        >
          <NotesRoleAvatar name={role.name} />
          <span>{role.name}</span>
          <NotesChevronIcon className="notes-role-chevron" />
        </Button>
      }
      actions={{
        label: "新建备忘录",
        items: [],
        toolbar: {
          items: [
            {
              label: "AI 新建",
              icon: "sparkle",
              onClick: () => navigation.push({ page: "ai-new", role }),
              className: "notes-footer-ai",
              navContent: (
                <>
                  <NotesSparkleIcon />
                  AI 新建
                </>
              ),
            },
            {
              label: "新建",
              icon: "add",
              onClick: createNote,
              className: "notes-footer-create",
              navContent: (
                <>
                  <NotesPlusIcon />
                  新建
                </>
              ),
            },
          ],
          render: (buttons) => (
            <Toolbar className="notes-list-footer">
              <output className="notes-list-total">{visibleEntries.length} 条</output>
              <div className="notes-footer-actions" role="group" aria-label="新建备忘录">
                {buttons}
              </div>
            </Toolbar>
          ),
        },
      }}
    >
      <SearchField className="notes-search" label="搜索备忘录" value={query} onChange={setQuery} />
      {visibleEntries.length ? (
        <ul className="notes-entry-list" aria-label="备忘录列表">
          {visibleEntries.map((entry) => (
            <NotesEntryRow
              key={entry.id}
              entry={entry}
              onOpen={() => navigation.push({ page: "edit", draft: { ...entry, persisted: true } })}
            />
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={search ? <NotesSearchIcon /> : <NotesPenIcon />}
          title={search ? "没有找到备忘录" : "还没有备忘录"}
        >
          {search ? "换个关键词，或切换到其他角色看看。" : "写下一点想法，或者让 AI 先起个草。"}
        </EmptyState>
      )}
    </AppPage>
  );
}

function NotesEntryRow({ entry, onOpen }: { entry: NoteEntry; onOpen: () => void }) {
  const title = noteTitle(entry.blocks);
  const summary = noteSummary(entry.blocks);
  const imageCount = entry.blocks.filter((block) => block.type === "image").length;
  return (
    <li data-list-item>
      <button type="button" className="notes-entry" data-pressable onClick={onOpen}>
        <span className="notes-entry-copy">
          <span className="notes-entry-title">{title}</span>
          {summary ? <span className="notes-entry-summary">{summary}</span> : null}
          <span className="notes-entry-meta">
            <time dateTime={entry.updatedAt}>{formatNoteDate(entry.updatedAt)}</time>
            {imageCount ? <span className="notes-entry-tag">{imageCount} 张图片</span> : null}
          </span>
        </span>
        <NotesChevronIcon className="notes-entry-chevron" />
      </button>
    </li>
  );
}

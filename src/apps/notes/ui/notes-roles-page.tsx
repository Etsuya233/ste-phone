import {
  AppPage,
  Button,
  EmptyState,
  Notice,
  SearchField,
} from "../../../frontend/foundation/foundation.tsx";
import { useEffect, useState } from "react";
import type { NotesService, NotesSnapshot } from "../notes-service.ts";
import { noteRoleKey, type NotesRole } from "../notes.ts";
import { NotesChevronIcon } from "./notes-icons.tsx";
import { NotesRoleAvatar } from "./notes-role-avatar.tsx";

export function NotesRolesPage({
  notes,
  snapshot,
  current,
  onBack,
  onSelected,
}: {
  notes: NotesService;
  snapshot: NotesSnapshot;
  current: boolean;
  onBack: () => void;
  onSelected?: () => void;
}) {
  const [result, setResult] = useState<Awaited<ReturnType<NotesService["readRoles"]>> | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!current) {
      return;
    }
    let disposed = false;
    void notes.readRoles().then((roles) => {
      if (!disposed) {
        setResult(roles);
      }
    });
    return () => {
      disposed = true;
    };
  }, [current, notes, retry]);
  useEffect(() => {
    if (current && chosen) {
      onSelected?.();
    }
  }, [current, chosen, onSelected]);

  async function choose(role: NotesRole) {
    setSaveError(null);
    try {
      await notes.selectRole(role);
      setChosen(true);
    } catch (error) {
      setSaveError((error as Error).message);
    }
  }

  const keyword = query.trim().toLocaleLowerCase();
  const matches =
    result?.roles.filter(({ name, id, scopeId }) =>
      [name, id, scopeId].some((value) => value.toLocaleLowerCase().includes(keyword)),
    ) ?? [];
  const currentRole = snapshot.data.lastRole ? noteRoleKey(snapshot.data.lastRole) : null;
  const roleNames = new Set<string>();
  const duplicateNames = new Set<string>();
  for (const role of result?.roles ?? []) {
    if (roleNames.has(role.name)) {
      duplicateNames.add(role.name);
    }
    roleNames.add(role.name);
  }

  return (
    <AppPage
      className="notes-page notes-roles-page"
      title="选择角色"
      largeTitle="选择角色"
      back={
        snapshot.saving ? undefined : { label: onSelected ? "备忘录" : "主屏幕", onClick: onBack }
      }
    >
      {saveError ? <Notice tone="error">{saveError}</Notice> : null}
      {result?.error ? (
        <div className="notes-notice" role="status">
          <p>{result.error}</p>
          <Button
            disabled={snapshot.saving}
            onClick={() => {
              setResult(null);
              setRetry((value) => value + 1);
            }}
          >
            重试读取角色
          </Button>
        </div>
      ) : null}
      {!result ? (
        <p className="notes-message" role="status">
          正在读取角色…
        </p>
      ) : null}
      {result?.roles.length ? (
        <SearchField label="搜索角色" value={query} onChange={setQuery} />
      ) : null}
      {matches.length ? (
        <ul className="notes-role-list" aria-label="角色列表">
          {matches.map((role) => {
            const key = noteRoleKey(role);
            return (
              <li key={key} data-list-item>
                <NotesRoleRow
                  role={role}
                  noteCount={
                    snapshot.data.entries.filter((entry) => noteRoleKey(entry.role) === key).length
                  }
                  current={key === currentRole}
                  duplicate={duplicateNames.has(role.name)}
                  disabled={snapshot.saving || chosen}
                  onChoose={() => void choose(role)}
                />
              </li>
            );
          })}
        </ul>
      ) : result && !result.error ? (
        <EmptyState title={keyword ? "没有匹配的角色" : "暂无可选角色"} />
      ) : null}
    </AppPage>
  );
}

function NotesRoleRow({
  role,
  noteCount,
  current,
  duplicate,
  disabled,
  onChoose,
}: {
  role: NotesRole;
  noteCount: number;
  current: boolean;
  duplicate: boolean;
  disabled: boolean;
  onChoose: () => void;
}) {
  return (
    <button
      type="button"
      className="notes-role-row"
      data-pressable
      disabled={disabled}
      aria-current={current ? "true" : undefined}
      onClick={onChoose}
    >
      <NotesRoleAvatar name={role.name} />
      <span className="notes-role-copy">
        <span className="notes-role-name">{role.name}</span>
        <span className="notes-role-meta">
          {noteCount ? `${noteCount} 条备忘` : "暂无备忘"}
          {duplicate ? ` · ${role.scopeId} · ${role.id}` : ""}
        </span>
      </span>
      {current ? (
        <span className="notes-role-current">当前</span>
      ) : (
        <NotesChevronIcon className="notes-role-chevron" />
      )}
    </button>
  );
}

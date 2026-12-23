import { Checkbox } from "../../../frontend/foundation/checkbox.tsx";
import { SearchField } from "../../../frontend/foundation/search-field.tsx";
import { Toolbar } from "../../../frontend/foundation/toolbar.tsx";
import { useState, type ReactNode } from "react";
import { Alert } from "../../../frontend/foundation/alert.tsx";
import { Button } from "../../../frontend/foundation/button.tsx";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import { readProfileSummary } from "../profile-fields.ts";
import type { WechatSnapshot } from "../wechat.ts";
import { PersonAvatar, type WechatPageProps } from "./wechat-page.tsx";

/** 顶栏和侧滑共用返回行为。确认只对发起询问时的生成任务有效，提交后不可撤销。 */
export function MomentGenerationPage({
  active,
  wechat,
  state,
  title,
  right,
  action,
  disabled,
  onGenerate,
  onReturn,
  children,
}: Pick<WechatPageProps, "wechat" | "state"> & {
  active: boolean;
  title: string;
  right?: ReactNode;
  action?: string;
  disabled: boolean;
  onGenerate(): void;
  onReturn(): void;
  children: ReactNode;
}) {
  const task = state.momentGeneration;
  const [leaving, setLeaving] = useState<typeof task | null>(null);
  const confirming = task.status === "running" && leaving === task;
  function back() {
    if (task.status === "running") {
      setLeaving(task);
    } else if (task.status !== "saving") {
      onReturn();
    }
  }
  function stopAndReturn() {
    if (wechat.getSnapshot().momentGeneration === task) {
      wechat.moments.generation.cancel();
      onReturn();
    }
  }
  return (
    <>
      <Page
        className="wechat-moment-generation-page"
        inert={confirming}
        navBar={
          <NavBar
            title={title}
            back={{ label: "返回", onClick: back, disabled: task.status === "saving" }}
            right={right}
          />
        }
        footer={
          action &&
          task.status !== "running" &&
          task.status !== "saving" && (
            <Toolbar variant="action">
              <Button
                className="wechat-generate-action"
                variant="filled"
                disabled={disabled}
                onClick={onGenerate}
              >
                {action}
              </Button>
            </Toolbar>
          )
        }
      >
        {children}
      </Page>
      {confirming && (
        <Alert
          active={active}
          title="停止生成并返回？"
          onDismiss={() => setLeaving(null)}
          actions={[
            { label: "继续生成", onClick: () => setLeaving(null) },
            { label: "停止并返回", onClick: stopAndReturn },
          ]}
        >
          {task.kind === "interaction"
            ? "停止后不会发布评论。继续生成会直接发布生成的评论。"
            : "停止后不会生成新草稿。"}
        </Alert>
      )}
    </>
  );
}

export function MomentPersonList({
  people,
  disabled,
  selected,
  onChoose,
}: {
  people: WechatSnapshot["people"];
  disabled: boolean;
  selected?: readonly string[];
  onChoose(id: string): void;
}) {
  const [query, setQuery] = useState("");
  const keyword = query.trim().toLocaleLowerCase();
  const visible = people.filter((person) => person.name.toLocaleLowerCase().includes(keyword));
  return (
    <>
      {(!selected || people.length > 5) && (
        <SearchField
          className="wechat-search"
          label="搜索人物"
          value={query}
          disabled={disabled}
          onChange={setQuery}
        />
      )}
      <GroupedList
        title={selected ? "评论人" : undefined}
        description={
          selected &&
          (selected.length
            ? `已选 ${selected.length}/5 人，每人至少评论一次。`
            : "不选时由 AI 挑选，最多可选 5 人。")
        }
      >
        {visible.map((person) => {
          const checked = !!selected?.includes(person.id);
          const identity = (
            <>
              <PersonAvatar path={person.avatar?.imagePath} name={person.name} />
              <span className="wechat-moment-person-copy">
                <strong>{person.name}</strong>
                <small>{readProfileSummary(person.profileText)}</small>
              </span>
            </>
          );
          return selected ? (
            <ListCell
              key={person.id}
              title={
                <Checkbox
                  checked={checked}
                  disabled={disabled || (!checked && selected.length >= 5)}
                  onCheckedChange={() => onChoose(person.id)}
                >
                  {identity}
                </Checkbox>
              }
            />
          ) : (
            <ListCell
              key={person.id}
              disabled={disabled}
              title={<span className="wechat-moment-person">{identity}</span>}
              onClick={() => onChoose(person.id)}
            />
          );
        })}
        {!visible.length && (
          <p className="wechat-notice" role="status">
            找不到匹配的人物。
          </p>
        )}
      </GroupedList>
    </>
  );
}

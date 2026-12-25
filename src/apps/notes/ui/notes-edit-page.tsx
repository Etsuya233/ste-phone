import { ActionToolbar, type PageAction } from "../../../frontend/foundation/application-bar.tsx";
import { Toolbar } from "../../../frontend/foundation/toolbar.tsx";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { AppId } from "../../../core/launcher/catalog.ts";
import { Alert } from "../../../frontend/foundation/alert.tsx";
import { Button } from "../../../frontend/foundation/button.tsx";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
import type { Navigation } from "../../../frontend/foundation/navigation-stack.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
import type { GalleryPublic } from "../../gallery/public.ts";
import type { NotesService } from "../notes-service.ts";
import type { NotesRoute } from "./notes-app.tsx";
import { NotesEditor, type NotesEditorHandle } from "./notes-editor.tsx";
import { NotesImageIcon, NotesSparkleIcon, NotesTrashIcon } from "./notes-icons.tsx";
import { NotesWriting } from "./notes-writing.tsx";
import { useNoteDraft, type NotesDraftStart } from "./use-note-draft.ts";
import { useNotesWriting } from "./use-notes-writing.ts";

export type { NotesDraftStart } from "./use-note-draft.ts";

const confirmations = {
  writing: { title: "放弃本次 AI 写作？", message: "未采用的内容会被舍弃。", action: "放弃" },
  draft: {
    title: "舍弃未保存的修改？",
    message: "返回列表后，未保存的修改会被舍弃。",
    action: "舍弃",
  },
  delete: { title: "删除这条备忘录？", message: "删除后无法恢复。", action: "删除" },
};

export function NotesEditPage({
  notes,
  gallery,
  navigation,
  onOpen,
  quitBlocked,
  draft,
}: {
  notes: NotesService;
  gallery: GalleryPublic;
  navigation: Navigation<NotesRoute>;
  onOpen: (app: AppId) => void;
  quitBlocked: RefObject<boolean>;
  draft: NotesDraftStart;
}) {
  const editor = useRef<NotesEditorHandle>(null);
  const body = useRef<HTMLDivElement>(null);
  const insertionPoint = useRef(0);
  const [showWriting, setShowWriting] = useState(false);
  const [confirmation, setConfirmation] = useState<keyof typeof confirmations | null>(null);
  const editing = useNoteDraft(notes, draft, navigation);
  const writing = useNotesWriting(
    notes,
    draft.role,
    draft.id,
    draft.persisted ? `note:${draft.id}` : "new",
  );
  const writingLocked = writing.state.stage !== "prompt";
  const readonly = editing.busy || writingLocked;
  const blocksQuit = editing.phase !== "leaving" && (editing.changed || writingLocked);
  useLayoutEffect(() => {
    quitBlocked.current = blocksQuit;
    return () => {
      quitBlocked.current = false;
    };
  }, [quitBlocked, blocksQuit]);
  useLayoutEffect(() => {
    if (editing.error && navigation.current) {
      // 顶栏提交时可能停在长文末尾，失败后让原页内的提示可见。
      body.current!.parentElement!.scrollTop = 0;
    }
  }, [editing.error, navigation.current]);

  function saveAndReturn() {
    if (writingLocked) {
      setConfirmation("writing");
    } else {
      void editing.saveAndReturn();
    }
  }

  function confirm() {
    setConfirmation(null);
    switch (confirmation) {
      case "writing":
        writing.discard();
        setShowWriting(false);
        void editing.saveAndReturn();
        break;
      case "draft":
        navigation.pop();
        break;
      case "delete":
        void editing.deleteAndReturn();
        break;
    }
  }

  function pickImage() {
    const position = editor.current!.getInsertionPoint();
    navigation.push({
      page: "pick-image",
      onChoose: (image) => editor.current!.insertImageAt(position, image),
    });
  }

  const tools: PageAction[] = [
    {
      label: "插入图片",
      icon: "image",
      className: "notes-edit-tool",
      disabled: readonly,
      onClick: pickImage,
      leading: <NotesImageIcon />,
    },
    {
      label: "AI 写作",
      icon: "sparkle",
      className: "notes-edit-tool",
      disabled: readonly,
      expanded: showWriting,
      leading: <NotesSparkleIcon />,
      onClick: () => {
        if (!showWriting) {
          body.current!.parentElement!.scrollTop = 0;
        }
        setShowWriting(!showWriting);
      },
    },
  ];
  if (draft.persisted) {
    tools.push({
      label: "删除",
      icon: "clear",
      variant: "danger",
      className: "notes-edit-delete",
      disabled: readonly,
      onClick: () => setConfirmation("delete"),
      leading: <NotesTrashIcon />,
    });
  }
  const alert = confirmation ? confirmations[confirmation] : null;
  return (
    <>
      <Page
        className="notes-page notes-edit-page"
        inert={alert !== null}
        navBar={
          <NavBar
            title={draft.role.name}
            back={editing.busy ? undefined : { label: "备忘录", onClick: saveAndReturn }}
            right={
              <Button disabled={editing.busy} onClick={saveAndReturn}>
                完成
              </Button>
            }
          />
        }
        footer={
          <ActionToolbar label="备忘录编辑" items={tools}>
            {([image, writing, remove]) => (
              <Toolbar className="notes-edit-footer">
                <div className="notes-edit-tools" role="group" aria-label="备忘录编辑">
                  {image}
                  {writing}
                </div>
                {remove}
              </Toolbar>
            )}
          </ActionToolbar>
        }
      >
        <div className="notes-edit-body" ref={body}>
          {showWriting ? (
            <NotesWriting
              writing={writing}
              disabled={editing.busy}
              focusInstruction={navigation.current}
              onOpen={onOpen}
              onGenerate={() => {
                insertionPoint.current = editor.current!.getInsertionPoint();
                void writing.generate();
              }}
              onAccept={(text) => {
                editor.current!.insertTextAt(insertionPoint.current, text);
                writing.setInstruction("");
                writing.discard();
                setShowWriting(false);
              }}
            />
          ) : null}
          {editing.error ? (
            <div className="notes-notice notes-notice--error" role="alert">
              <p>{editing.error}</p>
              {editing.changed ? (
                <Button disabled={readonly} onClick={() => setConfirmation("draft")}>
                  舍弃修改
                </Button>
              ) : null}
            </div>
          ) : null}
          {editing.phase === "saving" || editing.phase === "deleting" ? (
            <p className="notes-notice" role="status">
              {editing.phase === "saving" ? "正在保存…" : "正在删除…"}
            </p>
          ) : null}
          <div className="notes-editor-surface">
            <NotesEditor
              ref={editor}
              initialBlocks={draft.blocks}
              readOnly={readonly}
              onChange={editing.setBlocks}
              gallery={gallery}
              onOpenImage={(image) => {
                if (!readonly) {
                  navigation.push({ page: "view-image", image });
                }
              }}
            />
          </div>
        </div>
      </Page>
      {alert ? (
        <Alert
          title={alert.title}
          active={navigation.current}
          onDismiss={() => setConfirmation(null)}
          actions={[
            { label: "取消", onClick: () => setConfirmation(null) },
            { label: alert.action, onClick: confirm },
          ]}
        >
          {alert.message}
        </Alert>
      ) : null}
    </>
  );
}

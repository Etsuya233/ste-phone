import { DiaryEntryImage } from "./diary-entry-image.tsx";
import { useEffect, useMemo, useRef, useState } from "react";
import type { DiaryEntry } from "../diary.ts";
import { isDiaryImageTaskRunning, isDiaryRunning } from "../diary.ts";
import { readDiaryBooks, sameDiaryAuthor } from "../diary-books.ts";
import { formatWrittenAt } from "../diary-time.ts";
import { ActionSheet } from "../../../frontend/foundation/action-sheet.tsx";
import { Alert } from "../../../frontend/foundation/alert.tsx";
import { Button } from "../../../frontend/foundation/button.tsx";
import { Icon } from "../../../frontend/foundation/icon.tsx";
import { DiaryPage, type DiaryPageProps } from "./diary-page.tsx";
import { DiarySheet, DiarySheetHeading, useDiaryCopy } from "./diary-paper.tsx";
import type { ReadAloudController } from "../../../core/speech/read-aloud.ts";
import { readAloudSegmentRanges } from "../../../core/speech/read-aloud-segments.ts";
import { Toolbar } from "../../../frontend/foundation/toolbar.tsx";
import { ReadAloudPlayer } from "../../../frontend/read-aloud-player.tsx";
import { usePageReadAloud } from "../../../frontend/use-page-read-aloud.ts";

type DiaryEntryPageProps = Pick<DiaryPageProps, "diary" | "state" | "navigation"> & {
  entry: DiaryEntry;
  readAloud: ReadAloudController;
  onWrite: () => void | Promise<void>;
};

export function DiaryDetailPage(
  props: DiaryPageProps & { id: string; fromBookKey: string; readAloud: ReadAloudController },
) {
  const entry = props.state.data.entries.find((item) => item.id === props.id);
  const books = readDiaryBooks(props.state.authors, props.state.data.entries);
  const source = books.find((book) => book.key === props.fromBookKey);

  if (!entry) {
    return (
      <DiaryPage state={props.state} title="日记" onBack={props.navigation.pop} backLabel="日记本">
        <p className="diary-missing">这篇日记已经不在日记本里了。</p>
      </DiaryPage>
    );
  }

  async function writeAnother() {
    if (!props.state.chatId) {
      throw new Error("请先打开一个 ST 聊天");
    }
    if (source?.kind === "person") {
      if (source.unavailable) {
        throw new Error("这位人物已不在当前资料中，无法继续写");
      }
      const pending =
        props.state.generation.status === "save-error" ? props.state.generation.entry.author : null;
      if (pending && !sameDiaryAuthor(pending, source.author)) {
        throw new Error(`${pending.name} 的这一页还没收好，先去那本日记里收好再写`);
      }
      if (
        isDiaryRunning(props.state.generation) &&
        !sameDiaryAuthor(props.state.data.author, source.author)
      ) {
        throw new Error(`正在写 ${props.state.data.author?.name ?? "其他人"} 的日记，请稍后再写`);
      }
      if (!sameDiaryAuthor(props.state.data.author, source.author)) {
        await props.diary.selectAuthor(source.author!.id);
      }
    }
    props.diary.startWriting();
    props.navigation.push({ page: "write" });
  }

  return (
    <DiaryEntryPage
      diary={props.diary}
      state={props.state}
      navigation={props.navigation}
      readAloud={props.readAloud}
      entry={entry}
      onWrite={writeAnother}
    />
  );
}

export function DiaryEntryPage({
  diary,
  state,
  navigation,
  entry,
  readAloud,
  onWrite,
}: DiaryEntryPageProps) {
  const [confirm, setConfirm] = useState<"remove-image" | "delete" | null>(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { message: copyMessage, copy } = useDiaryCopy(entry.body);
  const contentId = JSON.stringify(["diary", state.chatId, entry.id]);
  const speech = usePageReadAloud(readAloud, navigation.current, contentId);
  const busy =
    state.preparing || isDiaryRunning(state.generation) || isDiaryImageTaskRunning(state.imageTask);

  async function writeAnother() {
    setError(null);
    try {
      await onWrite();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function deleteEntry() {
    setConfirm(null);
    setError(null);
    try {
      await diary.deleteEntry(entry.id);
      navigation.pop();
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  async function removeEntryImage() {
    setConfirm(null);
    setError(null);
    try {
      await diary.removeImage(entry.id);
    } catch {
      // 移除失败由 imageTask 在配图区展示，这里捕获拒绝避免未处理。
    }
  }

  return (
    <>
      <DiaryPage
        state={state}
        title="日记"
        onBack={navigation.pop}
        backLabel="日记本"
        inert={confirm !== null || actionsOpen}
        error={error}
        footer={
          speech.snapshot ? (
            <Toolbar variant="panel" className="diary-playback">
              <ReadAloudPlayer
                controller={readAloud}
                snapshot={speech.snapshot}
                title={entry.author.name}
                className="read-aloud-player--diary"
              />
            </Toolbar>
          ) : null
        }
        right={
          <Button
            className="diary-more"
            aria-label="更多操作"
            aria-haspopup="dialog"
            aria-expanded={actionsOpen}
            onClick={() => setActionsOpen(true)}
          >
            <Icon className="diary-more-icon">
              <svg viewBox="0 0 24 24">
                <circle cx="5" cy="12" r="1.8" />
                <circle cx="12" cy="12" r="1.8" />
                <circle cx="19" cy="12" r="1.8" />
              </svg>
            </Icon>
          </Button>
        }
      >
        <div className="diary-reader">
          <DiarySavedPaper
            entry={entry}
            state={state}
            navigation={navigation}
            copyMessage={copyMessage}
            activeSegment={speech.snapshot?.segment}
            onRequestRemove={() => setConfirm("remove-image")}
          />
        </div>
      </DiaryPage>
      {actionsOpen ? (
        <ActionSheet
          active={navigation.current}
          actions={[
            { label: "复制这一页", onClick: () => void copy() },
            speech.snapshot
              ? { label: "停止朗读", onClick: () => readAloud.stop(speech.snapshot?.owner) }
              : {
                  label: "朗读",
                  disabled: !state.chatId || !entry.body.trim(),
                  onClick: () => speech.start(entry.id, entry.body, contentId),
                },
            {
              label: "再写一篇",
              disabled: busy,
              onClick: () => void writeAnother(),
            },
            {
              label: "删除",
              destructive: true,
              disabled: busy,
              onClick: () => setConfirm("delete"),
            },
          ]}
          onDismiss={() => setActionsOpen(false)}
        />
      ) : null}
      {confirm ? (
        <DiaryRemovalAlert
          target={confirm}
          active={navigation.current}
          onDismiss={() => setConfirm(null)}
          onConfirm={() => void (confirm === "delete" ? deleteEntry() : removeEntryImage())}
        />
      ) : null}
    </>
  );
}

function DiaryRemovalAlert({
  target,
  active,
  onDismiss,
  onConfirm,
}: {
  target: "remove-image" | "delete";
  active: boolean;
  onDismiss(): void;
  onConfirm(): void;
}) {
  const deletingEntry = target === "delete";
  return (
    <Alert
      title={deletingEntry ? "删除这一页？" : "移除这一页的配图？"}
      active={active}
      onDismiss={onDismiss}
      actions={[
        { label: "保留", onClick: onDismiss, primary: true },
        { label: deletingEntry ? "删除" : "移除", destructive: true, onClick: onConfirm },
      ]}
    >
      <p>{deletingEntry ? "删除后无法恢复。" : "图片仍保留在图库，配图描述也会保留。"}</p>
    </Alert>
  );
}

function DiarySavedPaper({
  entry,
  state,
  navigation,
  copyMessage,
  activeSegment,
  onRequestRemove,
}: Pick<DiaryEntryPageProps, "entry" | "state" | "navigation"> & {
  copyMessage: string | null;
  activeSegment?: number;
  onRequestRemove(): void;
}) {
  const ranges = useMemo(() => readAloudSegmentRanges(entry.body), [entry.body]);
  const reading = activeSegment ? ranges[activeSegment - 1] : undefined;
  const readingMark = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!reading) {
      return;
    }
    readingMark.current?.scrollIntoView({
      block: "nearest",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, [reading]);
  return (
    <>
      <DiarySheet toneName={entry.author.name} className="diary-sheet--reading">
        <DiarySheetHeading worldTime={entry.worldTime} />
        <div className="diary-body">
          {reading ? (
            <>
              {entry.body.slice(0, reading.start)}
              <mark ref={readingMark} className="diary-reading">
                {reading.text}
              </mark>
              {entry.body.slice(reading.end)}
            </>
          ) : (
            entry.body
          )}
        </div>
        <p className="diary-signature">
          <span aria-hidden="true">——</span>
          {entry.author.name}
        </p>
      </DiarySheet>
      <DiaryEntryImage
        entry={entry}
        state={state}
        navigation={navigation}
        onRequestRemove={onRequestRemove}
      />
      <p className="diary-written-at">{formatWrittenAt(entry.createdAt)}</p>
      {copyMessage ? (
        <p className="diary-copy-status" role="status">
          {copyMessage}
        </p>
      ) : null}
    </>
  );
}

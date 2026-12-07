import type { CharacterProfile } from "../../data-source/public.ts";
import type { WechatConversation } from "../wechat.ts";
import type { WechatStickerLibrary } from "../wechat-sticker-library.ts";
import { findWechatSticker, type WechatStickerPack } from "../wechat-stickers.ts";
import { PersonAvatar } from "./wechat-page.tsx";
import { useLayoutEffect, useMemo, useRef, type ReactNode, type RefObject } from "react";
import { formatWechatTime } from "../wechat-time.ts";
import { WechatMemoryBarrier } from "./wechat-memory-barrier.tsx";
import { WechatMessageBubble } from "./wechat-message-bubble.tsx";
import type { useWechatMemory } from "./use-wechat-memory.tsx";
import { useWechatClock } from "./use-wechat-clock.ts";
import { WechatRichBubble } from "./wechat-rich-bubble.tsx";
import { WechatMentionAvatar } from "./wechat-mention-avatar.tsx";
import { useWechatTimelineWindow } from "./use-wechat-timeline-window.ts";
import { buildWechatTimeline, type WechatTimelineRow } from "./wechat-timeline.ts";
import type { ReadAloudController } from "../../../core/speech/read-aloud.ts";
import { ReadAloudControls } from "../../../frontend/read-aloud-controls.tsx";
import type { useWechatReadAloud } from "./use-wechat-read-aloud.ts";

export function WechatMessages({
  conversation,
  accountId,
  people,
  packs,
  stickers,
  active,
  speech,
  readAloud,
  memory,
  chatMenu,
  onOpenImage,
  onOpenPayment,
  onMention,
}: {
  conversation: WechatConversation | undefined;
  accountId: string | undefined;
  people: readonly CharacterProfile[];
  packs: readonly WechatStickerPack[];
  stickers: WechatStickerLibrary;
  active: boolean;
  speech: ReturnType<typeof useWechatReadAloud>;
  readAloud: ReadAloudController;
  memory: ReturnType<typeof useWechatMemory>;
  chatMenu: RefObject<HTMLButtonElement | null>;
  onOpenImage(messageId: string): void;
  onOpenPayment(messageId: string): void;
  onMention(name: string): void;
}) {
  const now = useWechatClock(active);
  const profiles = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);
  const identities = useMemo(
    () => new Map(conversation?.people.map((person) => [person.id, person])),
    [conversation?.people],
  );
  const { boundaries, focus, menuOpen, setFocus } = memory;
  const rows = useMemo(
    () => buildWechatTimeline(conversation?.messages, boundaries),
    [conversation?.messages, boundaries],
  );
  const timeline = useRef<HTMLDivElement>(null);
  const focusKey = focus && focus !== "chat-menu" ? "barrier:" + focus.barrierId : null;
  const focusIndex = focusKey === null ? -1 : rows.findIndex(({ key }) => key === focusKey);
  const virtualizer = useWechatTimelineWindow(timeline, rows, active, focusIndex);
  const virtualItems = virtualizer.getVirtualItems();
  const range = virtualizer.range;
  const focusInView =
    range !== null && focusIndex >= range.startIndex && focusIndex <= range.endIndex;
  useLayoutEffect(() => {
    if (!active || menuOpen || !focus) {
      return;
    }
    if (focus === "chat-menu") {
      chatMenu.current!.focus({ preventScroll: true });
    } else {
      if (focusIndex < 0) {
        return;
      }
      virtualizer.scrollToIndex(focusIndex, { align: "auto", behavior: "instant" });
      // Keep a remote row mounted until scrolling brings it into the normal window.
      if (!focusInView) {
        return;
      }
      virtualizer.elementsCache
        .get(focusKey!)!
        .querySelector<HTMLElement>("[data-barrier-id]")!
        .focus({ preventScroll: true });
    }
    setFocus(null);
  }, [active, menuOpen, focus, focusIndex, focusKey, focusInView, virtualizer, setFocus, chatMenu]);
  return (
    <div ref={timeline} className="wechat-messages" style={{ height: virtualizer.getTotalSize() }}>
      {virtualItems.map(({ key, index, start }) => {
        const row = rows[index]!;
        return (
          <div
            key={key}
            ref={virtualizer.measureElement}
            className="wechat-timeline-row"
            data-index={index}
            data-timeline-key={key}
            style={{ top: start }}
          >
            {row.type === "barrier" ? (
              <WechatMemoryBarrier
                barrier={row.boundary.barrier}
                effective={row.boundary.barrier.id === memory.effectiveId}
                position={row.boundary.position}
                onMenu={() => memory.openBarrier(row.boundary.barrier.id, row.boundary.position)}
              />
            ) : (
              <WechatTimelineMessage
                row={row}
                person={profiles.get(row.message.senderId)}
                savedName={identities.get(row.message.senderId)?.name}
                mine={row.message.senderId === accountId}
                group={conversation?.kind === "group"}
                active={active}
                now={now}
                packs={packs}
                stickers={stickers}
                readAloudControls={
                  speech.snapshot && speech.itemId === row.message.id ? (
                    <ReadAloudControls
                      controller={readAloud}
                      snapshot={speech.snapshot}
                      className="wechat-read-aloud"
                    />
                  ) : null
                }
                onMenu={() => memory.openMessage(row.message.id)}
                onMention={onMention}
                onOpenImage={onOpenImage}
                onOpenPayment={onOpenPayment}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function WechatTimelineMessage({
  row: { message, index, showTime },
  person,
  savedName,
  mine,
  group,
  active,
  now,
  packs,
  stickers,
  readAloudControls,
  onMenu,
  onMention,
  onOpenImage,
  onOpenPayment,
}: {
  row: Extract<WechatTimelineRow, { type: "message" }>;
  person: CharacterProfile | undefined;
  savedName: string | undefined;
  mine: boolean;
  group: boolean;
  active: boolean;
  now: ReturnType<typeof useWechatClock>;
  packs: readonly WechatStickerPack[];
  stickers: WechatStickerLibrary;
  readAloudControls: ReactNode;
  onMenu(): void;
  onMention(name: string): void;
  onOpenImage(messageId: string): void;
  onOpenPayment(messageId: string): void;
}) {
  const sender = person?.name ?? savedName!;
  const { content } = message;
  const sticker = content.type === "text" ? findWechatSticker(packs, content.text) : undefined;
  return (
    <>
      {showTime && (
        <time
          className="wechat-message-time"
          dateTime={message.createdAt}
          title={new Date(message.createdAt).toLocaleString("zh-CN")}
        >
          {formatWechatTime(message.createdAt, now)}
        </time>
      )}
      {message.recalled && (
        <p className="wechat-message-recall">{mine ? "你" : sender}撤回了一条消息</p>
      )}
      {content.type === "system" ? (
        <button type="button" className="wechat-system-message" onClick={onMenu}>
          {content.text}
        </button>
      ) : (
        <div
          className={`wechat-message ${mine ? "wechat-message--mine" : ""}${message.recalled ? " wechat-message--recalled" : ""}`}
        >
          {group ? (
            <WechatMentionAvatar
              path={person?.avatar?.imagePath}
              name={sender}
              active={active}
              onMention={onMention}
            />
          ) : (
            <PersonAvatar path={person?.avatar?.imagePath} name={sender} />
          )}
          <div className="wechat-message-body">
            {group ? <small className="wechat-message-sender">{sender}</small> : null}
            <WechatMessageBubble
              index={index}
              kind={content.type !== "text" ? "rich" : sticker ? "sticker" : "text"}
              onMenu={onMenu}
            >
              {content.type !== "text" ? (
                <WechatRichBubble
                  content={content}
                  recalled={message.recalled}
                  onOpen={() => {
                    if (content.type === "image") {
                      onOpenImage(message.id);
                    } else {
                      onOpenPayment(message.id);
                    }
                  }}
                />
              ) : sticker ? (
                <img
                  className="wechat-message-sticker"
                  src={stickers.imageUrl(sticker.image)}
                  alt={content.text}
                  title={sticker.description}
                />
              ) : (
                <>
                  <p>{content.text}</p>
                  <span className="wechat-message-width" aria-hidden="true">
                    {content.text}
                  </span>
                </>
              )}
            </WechatMessageBubble>
            {readAloudControls}
          </div>
        </div>
      )}
    </>
  );
}

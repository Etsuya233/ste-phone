import { useEffect, useRef, useState } from "react";
import { Page } from "../../../frontend/foundation/page.tsx";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
import { Button } from "../../../frontend/foundation/button.tsx";
import type { WechatPageProps } from "./wechat-page.tsx";
import { WechatChatComposer } from "./wechat-chat-composer.tsx";
import { conversationId, type WechatConversation } from "../wechat.ts";
import { useWechatMemory } from "./use-wechat-memory.tsx";
import { WechatMessages } from "./wechat-messages.tsx";
import { wechatChatWriteBusy } from "./wechat-chat-writing.ts";
import type { ReadAloudController } from "../../../core/speech/read-aloud.ts";
import { READ_ALOUD_PLAYER_HEIGHT, ReadAloudPlayer } from "../../../frontend/read-aloud-player.tsx";
import { useWechatReadAloud } from "./use-wechat-read-aloud.ts";

export type WechatChatProps = WechatPageProps & {
  id: string;
  active: boolean;
  readAloud: ReadAloudController;
};

export function WechatChat(props: WechatChatProps) {
  const { wechat, state, id } = props;
  const conversation = wechat.getConversation(id);
  const person = state.people.find((person) => person.id === id);
  const saved = conversation?.people.find((person) => person.id === id);
  const account = state.data.account;
  return (
    <WechatChatTimeline
      {...props}
      conversation={conversation}
      name={person?.name ?? saved?.name ?? "人物不可用"}
      currentId={account ? conversationId(account.scopeId, account.id, id) : null}
      canSend={!!person && !!account}
    />
  );
}

export function WechatChatTimeline({
  conversation,
  name,
  currentId,
  canSend,
  ...props
}: WechatChatProps & {
  conversation?: WechatConversation;
  name: string;
  currentId: string | null;
  canSend: boolean;
}) {
  const { wechat, state, navigation, id, active, readAloud, stickers, stickerState } = props;
  const [composerHeight, setComposerHeight] = useState(62);
  const [draft, setDraft] = useState(() => wechat.getDraft(id));
  useEffect(() => {
    // 指定发言页也可提交草稿，回到当前聊天时同步保存结果。
    if (active) {
      setDraft(wechat.getDraft(id));
    }
  }, [active, id, wechat]);
  const chatMenu = useRef<HTMLButtonElement>(null);
  const speech = useWechatReadAloud({
    controller: readAloud,
    active,
    chatId: state.chatId,
    conversation,
    packs: stickerState.packs,
    accountId: state.data.account?.id,
    people: state.people,
  });
  const memory = useWechatMemory({ ...props, conversation, speech });
  const reply =
    state.reply.status !== "idle" && state.reply.conversationId === currentId ? state.reply : null;
  const available = canSend && !state.error && !state.loading && !memory.error;
  const readAloudFooter = speech.snapshot ? READ_ALOUD_PLAYER_HEIGHT : 0;
  return (
    <>
      <Page
        inert={memory.menuOpen}
        className="wechat-chat"
        navBar={
          <NavBar
            title={
              reply?.status === "running"
                ? "用户正在输入..."
                : reply?.status === "saving"
                  ? "正在保存回复…"
                  : name
            }
            back={{ label: "微信", onClick: navigation.pop }}
            right={
              <Button ref={chatMenu} aria-label="聊天菜单" onClick={memory.openChat}>
                ···
              </Button>
            }
          />
        }
        footerHeight={composerHeight + readAloudFooter}
        footer={
          <>
            {speech.snapshot ? (
              <ReadAloudPlayer
                controller={readAloud}
                snapshot={speech.snapshot}
                title={speech.title ?? name}
                tone="wechat"
              />
            ) : null}
            <WechatChatComposer
              {...props}
              available={available}
              currentId={currentId}
              group={conversation?.kind === "group"}
              draft={draft}
              setDraft={setDraft}
              onHeightChange={setComposerHeight}
            />
          </>
        }
      >
        <WechatMessages
          key={currentId}
          memory={memory}
          chatMenu={chatMenu}
          active={active}
          conversation={conversation}
          accountId={state.data.account?.id}
          people={state.people}
          packs={stickerState.packs}
          stickers={stickers}
          onMention={(sender) => {
            const text = `${wechat.getDraft(id)}@${sender}`;
            setDraft(text);
            wechat.setDraft(id, text);
          }}
          onOpenImage={(messageId) => navigation.push({ page: "chat-image", id, messageId })}
          onOpenPayment={(messageId) => navigation.push({ page: "chat-payment", id, messageId })}
        />
        {!available && (
          <p className="wechat-notice">
            {memory.error ?? state.error ?? "当前人物资料不可用，仍可阅读历史。"}
          </p>
        )}
        {reply?.status === "error" && (
          <div className="wechat-reply" role="alert">
            <p>{reply.error}</p>
            {reply.retry && (
              <Button
                disabled={!available || wechatChatWriteBusy(state)}
                onClick={() => void wechat.retryReply(id)}
              >
                重试回复
              </Button>
            )}
          </div>
        )}
      </Page>
      {memory.sheet}
    </>
  );
}

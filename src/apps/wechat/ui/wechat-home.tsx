import { WechatContacts } from "./wechat-contacts.tsx";
import { WechatSendPreferences } from "./wechat-send-preferences.tsx";
import { useState } from "react";
import { AppPage } from "../../../frontend/foundation/app-page.tsx";
import { visibleConversations, conversationSummary } from "../conversation-summary.ts";
import { Button } from "../../../frontend/foundation/button.tsx";
import { Notice } from "../../../frontend/foundation/notice.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell, ListIcon } from "../../../frontend/foundation/list-cell.tsx";
import type { CharacterProfile } from "../../data-source/public.ts";
import type { WechatConversation, WechatPerson } from "../wechat.ts";
import { PersonAvatar, type WechatPageProps } from "./wechat-page.tsx";
import { PersonIdentity } from "./wechat-profile.tsx";
import { readProfileSummary } from "../profile-fields.ts";
import { formatWechatTime } from "../wechat-time.ts";

import { useWechatClock } from "./use-wechat-clock.ts";
import { WechatDiscover } from "./wechat-discover.tsx";

export function WechatHome({
  wechat,
  state,
  navigation,
  onHome,
  preferences,
  active,
}: WechatPageProps & { onHome(): void; active: boolean }) {
  const now = useWechatClock(active);
  const [tab, setTab] = useState("微信");
  const [query, setQuery] = useState("");
  const account = state.data.account;
  const self = account ? state.people.find((person) => person.id === account.id) : undefined;
  const conversations = visibleConversations(state.data);
  return (
    <AppPage
      title={tab}
      back={{ label: "主屏幕", onClick: onHome }}
      actions={{
        label: "会话操作",
        items: [
          ...(account && tab === "微信"
            ? [
                {
                  label: "发起群聊",
                  icon: "add" as const,
                  navContent: "＋",
                  disabled: state.loading || !!state.error,
                  onClick: () => navigation.push({ page: "group-details" }),
                },
              ]
            : []),
          { label: "刷新", icon: "refresh", onClick: () => void wechat.prepare() },
        ],
        more: account
          ? [
              { label: "切换帐号", onClick: () => navigation.push({ page: "accounts" }) },
              { label: "设置", onClick: () => navigation.push({ page: "settings" }) },
            ]
          : undefined,
      }}
      tabs={{
        appName: "微信",
        label: "微信导航",
        className: "wechat-tabs",
        items: tabs,
        value: tab,
        onSelect: setTab,
      }}
    >
      {(section) => (
        <>
          {state.loading && <p className="wechat-notice">正在读取人物…</p>}
          {state.error && <Notice tone="error">{state.error}</Notice>}
          {section === "发现" ? (
            <WechatDiscover state={state} navigation={navigation} />
          ) : !account ? (
            <div className="wechat-welcome">
              <h2>选择你的帐号</h2>
              <p>以人物的视角，聊聊故事里的日常。</p>
              <Button onClick={() => navigation.push({ page: "accounts" })}>选择帐号</Button>
            </div>
          ) : (
            <>
              {section === "微信" && (
                <WechatConversations
                  account={account}
                  conversations={conversations}
                  people={state.people}
                  now={now}
                  onOpen={(id, group) =>
                    navigation.push({ page: group ? "group-chat" : "chat", id })
                  }
                />
              )}
              {section === "通讯录" && (
                <WechatContacts
                  people={state.people}
                  accountId={account.id}
                  query={query}
                  onQuery={setQuery}
                  onOpen={(id) => navigation.push({ page: "person", id })}
                />
              )}
              {section === "我" && (
                <WechatMe
                  preferences={preferences}
                  name={self?.name ?? account.name}
                  path={self?.avatar?.imagePath}
                  profileText={self?.profileText ?? ""}
                  onOpenProfile={() => navigation.push({ page: "person", id: account.id })}
                  onSwitchAccount={() => navigation.push({ page: "accounts" })}
                  onOpenStickers={() => navigation.push({ page: "stickers" })}
                  onOpenSettings={() => navigation.push({ page: "settings" })}
                />
              )}
            </>
          )}
        </>
      )}
    </AppPage>
  );
}

function WechatConversations({
  account,
  conversations,
  people,
  onOpen,
  now,
}: {
  account: WechatPerson;
  conversations: readonly WechatConversation[];
  people: readonly CharacterProfile[];
  onOpen(id: string, group: boolean): void;
  now: Date;
}) {
  return (
    <div className="wechat-rows">
      {conversations.length ? (
        conversations.map((conversation) => {
          const group = conversation.kind === "group" ? conversation : undefined;
          const other = group
            ? undefined
            : conversation.people.find((person) => person.id !== account.id);
          const last = conversation.messages.at(-1);
          const person = other && people.find((item) => item.id === other.id);
          const name = group?.name ?? person?.name ?? other!.name;
          const summary = conversationSummary(conversation);
          return (
            <button
              type="button"
              className="wechat-row wechat-row--conversation"
              data-list-item
              data-pressable
              key={conversation.id}
              onClick={() => onOpen(group?.id ?? other!.id, !!group)}
            >
              {group ? (
                <span className="wechat-avatar wechat-group-avatar">
                  {group.memberIds.slice(0, 4).map((id) => {
                    const member = people.find((item) => item.id === id);
                    return (
                      <PersonAvatar
                        key={id}
                        path={member?.avatar?.imagePath}
                        name={member?.name ?? group.people.find((item) => item.id === id)!.name}
                      />
                    );
                  })}
                </span>
              ) : (
                <PersonAvatar path={person?.avatar?.imagePath} name={name} />
              )}
              <span>
                <span className="wechat-conversation-heading">
                  <strong>{name}</strong>
                  {last ? (
                    <time
                      dateTime={last.createdAt}
                      title={new Date(last.createdAt).toLocaleString("zh-CN")}
                    >
                      {formatWechatTime(last.createdAt, now, true)}
                    </time>
                  ) : null}
                </span>
                <small>{summary}</small>
              </span>
            </button>
          );
        })
      ) : (
        <p className="wechat-notice">还没有聊天，去通讯录找个人说说话。</p>
      )}
    </div>
  );
}

function WechatMe({
  preferences,
  name,
  profileText,
  path,
  onOpenProfile,
  onSwitchAccount,
  onOpenStickers,
  onOpenSettings,
}: {
  preferences: WechatPageProps["preferences"];
  name: string;
  profileText: string;
  path?: string;
  onOpenProfile(): void;
  onSwitchAccount(): void;
  onOpenStickers(): void;
  onOpenSettings(): void;
}) {
  return (
    <div className="wechat-me">
      <PersonIdentity name={name} path={path} summary={readProfileSummary(profileText)} />
      <GroupedList>
        <ListCell
          leading={
            <ListIcon
              tint="#0a84ff"
              path="M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 7 0 0 1 16 0"
            />
          }
          title="个人资料"
          onClick={onOpenProfile}
        />
        <ListCell
          leading={<ListIcon tint="#30b85b" path="M4 8h16l-4-4m4 12H4l4 4" />}
          title="切换帐号"
          onClick={onSwitchAccount}
        />
        <ListCell
          leading={
            <ListIcon
              tint="#ff9500"
              path="M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM8.5 9v1m7-1v1m-7.5 4q4 6 8 0"
            />
          }
          title="表情包"
          onClick={onOpenStickers}
        />
        <ListCell
          leading={
            <ListIcon
              tint="#85858f"
              path="M3 6h3m4 0h11M3 12h11m4 0h3M3 18h3m4 0h11M10 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm8 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm-8 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z"
            />
          }
          title="设置"
          onClick={onOpenSettings}
        />
      </GroupedList>
      <WechatSendPreferences preferences={preferences} />
    </div>
  );
}

const tabs = [
  { name: "微信", pivotLabel: "聊天", icon: <ChatTabIcon /> },
  { name: "通讯录", icon: <ContactsTabIcon /> },
  { name: "发现", icon: <DiscoverTabIcon /> },
  { name: "我", icon: <MeTabIcon /> },
];

function ChatTabIcon() {
  return (
    <svg viewBox="0 0 24 24">
      <path d="M12 4c-4.7 0-8.5 3-8.5 6.7 0 2.1 1.2 4 3.1 5.2l-.7 2.5 3-1.4c1 .3 2 .4 3.1.4 4.7 0 8.5-3 8.5-6.7S16.7 4 12 4Z" />
      <g className="ios-tab-icon-detail" fill="currentColor" stroke="none">
        <circle cx="8.6" cy="10.6" r="0.9" />
        <circle cx="12" cy="10.6" r="0.9" />
        <circle cx="15.4" cy="10.6" r="0.9" />
      </g>
    </svg>
  );
}

function ContactsTabIcon() {
  return (
    <svg viewBox="0 0 24 24">
      <rect x="4.5" y="4" width="15" height="16" rx="2.5" />
      <g className="ios-tab-icon-detail" stroke="currentColor">
        <path d="M8 4v16" />
        <circle cx="14" cy="10.2" r="2.2" />
        <path d="M10.8 16.4c.5-1.5 1.7-2.3 3.2-2.3s2.7.8 3.2 2.3" />
      </g>
    </svg>
  );
}

function MeTabIcon() {
  return (
    <svg viewBox="0 0 24 24">
      <circle cx="12" cy="8.2" r="3.4" />
      <path d="M5.3 20c.7-3.4 3.4-5.4 6.7-5.4s6 2 6.7 5.4" />
    </svg>
  );
}

function DiscoverTabIcon() {
  return (
    <svg viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="8.5" />
      <path
        className="ios-tab-icon-detail"
        stroke="currentColor"
        d="m15.8 8.2-2.5 5.1-5.1 2.5 2.5-5.1Z"
      />
    </svg>
  );
}

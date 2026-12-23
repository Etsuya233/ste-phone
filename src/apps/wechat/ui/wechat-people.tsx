import {
  AppPage,
  EmptyState,
  GroupedList,
  ListCell,
  Notice,
  SearchField,
} from "../../../frontend/foundation/foundation.tsx";
import { useState } from "react";
import { MomentFeed } from "./wechat-moments.tsx";
import { PersonAvatar, type WechatPageProps } from "./wechat-page.tsx";
import { PersonIdentity, ProfileFields } from "./wechat-profile.tsx";

export function WechatAccounts({ wechat, state, navigation }: WechatPageProps) {
  const [query, setQuery] = useState("");
  const names = new Map<string, number>();
  for (const person of state.people) {
    names.set(person.name, (names.get(person.name) ?? 0) + 1);
  }
  const keyword = query.trim().toLocaleLowerCase();
  const matches = state.people.filter(
    ({ name, id }) =>
      name.toLocaleLowerCase().includes(keyword) || id.toLocaleLowerCase().includes(keyword),
  );
  return (
    <AppPage title="切换帐号" back={{ label: "微信", onClick: navigation.pop }}>
      <p className="wechat-notice">
        选择当前使用的人物。切换会停止正在生成的回复，保存期间请等待。
      </p>
      {state.error && <Notice tone="error">{state.error}</Notice>}
      {state.people.length ? (
        <SearchField label="搜索帐号" value={query} onChange={setQuery} />
      ) : null}
      <div className="wechat-rows">
        {matches.map((person) => (
          <button
            type="button"
            className="wechat-row"
            data-list-item
            data-pressable
            key={person.id}
            disabled={
              state.barrierSaving ||
              state.writeBusy ||
              state.loading ||
              !!state.error ||
              state.reply.status === "sending" ||
              state.reply.status === "saving" ||
              state.momentGeneration.status === "saving"
            }
            onClick={() =>
              void wechat.selectAccount(person.id).then((saved) => {
                if (saved && person.id === state.data.account?.id) {
                  navigation.pop();
                }
              })
            }
          >
            <PersonAvatar path={person.avatar?.imagePath} name={person.name} />
            <span>
              <strong>{person.name}</strong>
              {names.get(person.name)! > 1 && <small>{person.id}</small>}
            </span>
            {state.data.account?.id === person.id && (
              <span className="wechat-row-mark" aria-label="当前帐号">
                ✓
              </span>
            )}
          </button>
        ))}
      </div>
      {!state.loading && !matches.length && !state.error && (
        <EmptyState title={keyword ? "没有匹配的帐号" : "当前资料中没有可选人物。"} />
      )}
    </AppPage>
  );
}

export function WechatPerson({ state, navigation, id }: WechatPageProps & { id: string }) {
  const [section, setSection] = useState("资料");
  const person = state.people.find((item) => item.id === id);
  const self = state.data.account?.id === id;
  const guidance = state.data.replyGuidance?.[state.scopeId!]?.[id];
  const content = person ? (
    <>
      <GroupedList>
        <PersonIdentity path={person.avatar?.imagePath} name={person.name} />
        <ListCell
          title="回复指导"
          value={guidance ? undefined : "未设置"}
          subtitle={guidance}
          onClick={() => navigation.push({ page: "reply-guidance", id })}
        />
      </GroupedList>
      {person.profileText ? (
        <ProfileFields name={person.name} profileText={person.profileText} />
      ) : (
        <p className="wechat-notice">暂无人物简介。</p>
      )}
    </>
  ) : (
    <p className="wechat-notice">当前人物资料不可用。</p>
  );
  return (
    <AppPage
      className="wechat-person-page"
      title={self ? "个人资料" : "人物资料"}
      back={{ label: self ? "我" : "微信", onClick: navigation.pop }}
      tabs={{
        appName: person?.name ?? "微信",
        label: "人物栏目",
        value: section,
        onSelect: setSection,
        items: personTabs,
      }}
      actions={
        self
          ? undefined
          : {
              label: "联系人操作",
              items: [
                {
                  label: "发消息",
                  icon: "send",
                  disabled: !person,
                  onClick: () => navigation.push({ page: "chat", id }),
                },
              ],
            }
      }
    >
      {(tab) =>
        tab === "资料" ? content : <PersonMoments state={state} navigation={navigation} id={id} />
      }
    </AppPage>
  );
}

const personTabs = [
  {
    name: "资料",
    icon: (
      <svg viewBox="0 0 24 24">
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </svg>
    ),
  },
  {
    name: "动态",
    icon: (
      <svg viewBox="0 0 24 24">
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="m3 17 6-6 5 5 3-3 4 4" />
        <circle cx="16" cy="9" r="1" />
      </svg>
    ),
  },
];

function PersonMoments({
  state,
  navigation,
  id,
}: Pick<WechatPageProps, "state" | "navigation"> & { id: string }) {
  // 人物 ID 仅在当前资料空间内唯一，不能跨空间拼接同名或同 ID 的动态。
  const scopeId = state.scopeId;
  if (!scopeId || scopeId !== state.momentsScopeId) {
    return <EmptyState title="当前资料空间不可用" />;
  }
  const moments = state.data.moments?.[scopeId]?.filter(
    (moment) => moment.author.id === id && moment.author.scopeId === scopeId,
  );
  return moments?.length ? (
    <MomentFeed profile moments={moments} state={state} scopeId={scopeId} navigation={navigation} />
  ) : (
    <EmptyState title="还没有动态" />
  );
}

import { Toolbar } from "../../../frontend/foundation/toolbar.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
import { Button } from "../../../frontend/foundation/button.tsx";
import { PersonAvatar, type WechatPageProps } from "./wechat-page.tsx";
import { PersonIdentity, ProfileFields } from "./wechat-profile.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";

export function WechatAccounts({ wechat, state, navigation }: WechatPageProps) {
  return (
    <Page navBar={<NavBar title="切换帐号" back={{ label: "微信", onClick: navigation.pop }} />}>
      <p className="wechat-notice">
        选择当前使用的人物。切换会停止正在生成的回复，保存期间请等待。
      </p>
      {state.error && (
        <p className="wechat-notice" role="alert">
          {state.error}
        </p>
      )}
      <div className="wechat-rows">
        {state.people.map((person) => (
          <button
            type="button"
            className="wechat-row"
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
            <strong>{person.name}</strong>
            {state.data.account?.id === person.id && (
              <span className="wechat-row-mark" aria-label="当前帐号">
                ✓
              </span>
            )}
          </button>
        ))}
      </div>
      {!state.loading && !state.people.length && (
        <p className="wechat-notice">当前资料中没有可选人物。</p>
      )}
    </Page>
  );
}

export function WechatPerson({ state, navigation, id }: WechatPageProps & { id: string }) {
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
  const navBar = (
    <NavBar
      title={self ? "个人资料" : "人物资料"}
      back={{ label: self ? "我" : "微信", onClick: navigation.pop }}
    />
  );
  return self ? (
    <Page className="wechat-person-page" navBar={navBar}>
      {content}
    </Page>
  ) : (
    <Page
      className="wechat-person-page"
      navBar={navBar}
      footer={
        <Toolbar variant="action" className="wechat-action">
          <Button
            variant="filled"
            disabled={!person}
            onClick={() => navigation.push({ page: "chat", id })}
          >
            发消息
          </Button>
        </Toolbar>
      }
    >
      {content}
    </Page>
  );
}

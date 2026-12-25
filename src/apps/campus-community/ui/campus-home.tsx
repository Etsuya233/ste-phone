import { useEffect, useRef, useState } from "react";
import type { PageAction } from "../../../frontend/foundation/application-bar.tsx";
import { AppPage } from "../../../frontend/foundation/app-page.tsx";
import { CampusFeed, type CampusTab } from "./campus-feed.tsx";
import { FollowingIcon, HomeIcon, PersonIcon } from "./campus-icons.tsx";
import { CampusFeedback, type CampusPageProps } from "./campus-page.tsx";
import { CampusProfile } from "./campus-profiles.tsx";
import { useCampusClock } from "./use-campus-clock.ts";

const tabs = [
  { name: "首页", icon: <HomeIcon /> },
  { name: "关注", icon: <FollowingIcon /> },
  { name: "我", icon: <PersonIcon /> },
] as const;

export function CampusHome(props: CampusPageProps) {
  const { state, navigation, onHome, active } = props;
  const [tab, setTab] = useState<CampusTab>("首页");
  const now = useCampusClock(active);
  const top = useRef<HTMLDivElement>(null);
  const account = state.data.accounts.find((item) => item.id === state.data.activeAccountId);
  const writable = state.scopeKey !== null && state.phase === "idle";
  const commands: PageAction[] = [
    {
      label: "发布",
      icon: "write",
      navIcon: true,
      disabled: !account || !writable,
      onClick: () => navigation.push({ page: "compose" }),
    },
  ];
  if (tab === "首页") {
    commands.push({
      label: "AI 发帖",
      icon: "sparkle",
      navIcon: true,
      disabled: !writable,
      onClick: () => navigation.push({ page: "generate", postId: null }),
    });
  }
  useEffect(() => {
    const scroller = top.current?.closest(".ios-page-content");
    if (scroller instanceof HTMLElement) {
      scroller.scrollTo({ top: 0 });
    }
  }, [tab]);

  return (
    <AppPage<CampusTab>
      className="campus-page"
      title="Twitter"
      back={{ label: "主屏幕", onClick: onHome }}
      actions={{
        label: "帖子操作",
        items: commands,
      }}
      tabs={{
        appName: "Twitter",
        label: "Twitter",
        className: "campus-tab-bar",
        items: tabs,
        value: tab,
        onSelect: setTab,
      }}
    >
      <CampusFeedback service={props.service} state={state} />
      <div ref={top}>
        {tab === "我" ? (
          <CampusProfile {...props} account={account} now={now} self />
        ) : (
          <CampusFeed {...props} account={account} tab={tab} now={now} />
        )}
      </div>
    </AppPage>
  );
}

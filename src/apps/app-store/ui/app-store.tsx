import { useState, useSyncExternalStore } from "react";
import { appCatalog } from "../../../core/launcher/catalog.ts";
import type { AppId } from "../../../core/launcher/catalog.ts";
import type { HomeScreenSettings } from "../../settings/public.ts";
import { AppIcon } from "../../../frontend/system/app-icon.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
import { Button } from "../../../frontend/foundation/button.tsx";
import { Alert } from "../../../frontend/foundation/alert.tsx";

// 仅用于搜索，避免在应用简介里堆叠同义词。
const keywords: Partial<Record<AppId, string>> = {
  gallery: "相册 相片 相机胶卷",
  "image-playground": "绘画 画图 生图",
  "voice-playground": "语音 朗读 音频",
  "campus-community": "推特 社区",
  wechat: "朋友圈 聊天",
  database: "数据库",
  stopwatch: "计次 跑表",
  notes: "笔记",
  games: "游戏中心 游戏室",
  "mind-reader": "猜人物 猜谜 你想我猜 游戏 读心术",
  poker: "游戏 扑克牌 粤西锄大地 锄大D 大老二",
};

export function AppStore({
  active,
  homeScreen,
  onHome,
  onOpen,
}: {
  active: boolean;
  homeScreen: HomeScreenSettings;
  onHome: () => void;
  onOpen: (app: AppId) => void;
}) {
  const layout = useSyncExternalStore(homeScreen.subscribe, homeScreen.getSnapshot);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const installed = new Set([...layout.grid, ...layout.dock]);
  const query = search.trim().toLocaleLowerCase();
  const apps = (Object.keys(appCatalog) as AppId[]).filter(
    (id) =>
      id !== "app-store" &&
      `${appCatalog[id].name} ${appCatalog[id].description} ${keywords[id] ?? ""}`
        .toLocaleLowerCase()
        .includes(query),
  );
  return (
    <>
      <Page
        className="app-store"
        inert={error !== null}
        navBar={<NavBar title="App Store" back={{ label: "主屏幕", onClick: onHome }} />}
      >
        <div className="store-search">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="10" cy="10" r="7" />
            <path d="m15 15 6 6" />
          </svg>
          <input
            type="search"
            aria-label="搜索应用"
            placeholder="搜索应用"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <ul className="store-list" aria-label="应用列表">
          {apps.map((id) => (
            <li key={id} className="store-row">
              <AppIcon app={id} />
              <div className="store-details">
                <h2>{appCatalog[id].name}</h2>
                <p>{appCatalog[id].description}</p>
              </div>
              <Button
                className="store-action"
                aria-label={`${installed.has(id) ? "打开" : "获取"}${appCatalog[id].name}`}
                onClick={() => {
                  if (installed.has(id)) {
                    onOpen(id);
                  } else {
                    try {
                      homeScreen.install(id);
                    } catch (cause) {
                      setError((cause as Error).message);
                    }
                  }
                }}
              >
                <span>{installed.has(id) ? "打开" : "获取"}</span>
              </Button>
            </li>
          ))}
        </ul>
        {apps.length === 0 ? (
          <div className="store-empty">
            <p role="status">没有找到相关应用</p>
            <Button onClick={() => setSearch("")}>显示全部应用</Button>
          </div>
        ) : null}
      </Page>
      {error !== null ? (
        <Alert
          title="安装失败"
          active={active}
          onDismiss={() => setError(null)}
          actions={[{ label: "好", onClick: () => setError(null) }]}
        >
          {error}
        </Alert>
      ) : null}
    </>
  );
}

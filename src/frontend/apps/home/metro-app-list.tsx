import { backAction } from "../../foundation/back-action.ts";
import { useEffect, useRef, useState, type Ref } from "react";
import { appCatalog, type AppId } from "../../../core/launcher/catalog.ts";
import { pin, unpin, type TileLayout } from "../../../core/launcher/tiles.ts";
import { Alert } from "../../foundation/alert.tsx";
import { MetroGlyph } from "../../system/metro-glyph.tsx";
import type { HomeProps } from "./desktop.ts";

const initials: Record<AppId, string> = {
  map: "D",
  gallery: "T",
  "image-playground": "T",
  "campus-community": "T",
  wechat: "W",
  "voice-playground": "S",
  browser: "L",
  games: "G",
  "mind-reader": "D",
  poker: "P",
  diary: "R",
  notes: "B",
  database: "F",
  "data-source": "Z",
  logs: "R",
  foundation: "Z",
  settings: "S",
  "app-store": "A",
  stopwatch: "M",
};
function groups(apps: readonly AppId[], search: string) {
  const query = search.trim().toLowerCase();
  const sorted = apps
    .filter(
      (id) =>
        appCatalog[id].name.toLowerCase().includes(query) || initials[id].toLowerCase() === query,
    )
    .sort(
      (a, b) =>
        initials[a].localeCompare(initials[b]) ||
        appCatalog[a].name.localeCompare(appCatalog[b].name, "zh-CN"),
    );
  return Map.groupBy(sorted, (id) => initials[id]);
}
interface ListProps extends Pick<HomeProps, "onOpen" | "onUninstall" | "active"> {
  installed: readonly AppId[];
  layout: TileLayout;
  save: (layout: TileLayout) => void;
  searchInput: Ref<HTMLInputElement>;
}
export function MetroAppList({
  installed,
  layout,
  save,
  onOpen,
  onUninstall,
  active,
  searchInput,
}: ListProps) {
  const [search, setSearch] = useState("");
  const [index, setIndex] = useState(false);
  const [remove, setRemove] = useState<AppId | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const sections = groups(installed, search);
  // 切出时保留筛选和滚动位置，关闭临时菜单与卸载确认。
  useEffect(() => {
    if (!active) {
      setIndex(false);
      setRemove(null);
    }
  }, [active]);
  function jump(letter: string) {
    setIndex(false);
    const target = list.current!.querySelector<HTMLButtonElement>(`[data-letter="${letter}"]`)!;
    list.current!.scrollTop = target.offsetTop;
    target.focus({ preventScroll: true });
  }
  return (
    <>
      <div className="metro-list-head">
        <span>所有应用</span>
      </div>
      <input
        ref={searchInput}
        type="search"
        aria-label="搜索应用"
        placeholder="搜索应用"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          list.current!.scrollTop = 0;
        }}
      />
      <div className="metro-list-body" ref={list}>
        {Array.from(sections, ([letter, ids]) => (
          <div key={letter}>
            <button
              className="metro-letter"
              data-letter={letter}
              aria-label={`字母索引 ${letter}`}
              onClick={() => setIndex(true)}
            >
              {letter}
            </button>
            {ids.map((id) => {
              const { name, removable } = appCatalog[id],
                pinned = layout.tiles.some((t) => t.app === id);
              const label = pinned ? "取消固定" : "固定到开始屏幕";
              return (
                <div key={id} className="metro-list-row">
                  <button
                    data-pressable
                    data-app={id}
                    aria-label={`打开${name}`}
                    onClick={(e) => onOpen(e, id)}
                  >
                    <MetroGlyph app={id} />
                    {name}
                  </button>
                  <button
                    title={label}
                    aria-label={label + name}
                    aria-pressed={pinned}
                    onClick={() => save((pinned ? unpin : pin)(layout, id))}
                  >
                    {pinned ? "−" : "＋"}
                  </button>
                  {removable ? (
                    <button
                      className="metro-uninstall"
                      aria-label={"卸载" + name}
                      onClick={() => setRemove(id)}
                    >
                      卸载
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        ))}
        {!sections.size && <p>没有匹配的应用</p>}
      </div>
      {index && (
        <div
          className="metro-index"
          ref={backAction({ onClick: () => setIndex(false) }, "menu")}
          onClick={() => setIndex(false)}
        >
          {[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((letter) => (
            <button key={letter} disabled={!sections.has(letter)} onClick={() => jump(letter)}>
              {letter}
            </button>
          ))}
        </div>
      )}
      {remove && (
        <Alert
          title={`卸载“${appCatalog[remove].name}”？`}
          active={active}
          onDismiss={() => setRemove(null)}
          actions={[
            { label: "取消", onClick: () => setRemove(null) },
            {
              label: "卸载",
              primary: true,
              onClick: () => {
                onUninstall(remove);
                setRemove(null);
              },
            },
          ]}
        >
          已保存的数据会保留，可随时从 App Store 重新安装。
        </Alert>
      )}
    </>
  );
}

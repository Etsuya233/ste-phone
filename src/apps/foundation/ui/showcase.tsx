import { useState } from "react";
import {
  SegmentedControl,
  Button,
  AppPage,
  GroupedList,
  ListCell,
  ListIcon,
  SearchField,
  EmptyState,
  Text,
  Icon,
  TabBar,
  Page,
  NavBar,
  Alert,
  ActionSheet,
  Notice,
} from "../../../frontend/foundation/foundation.tsx";
import type * as Foundation from "../../../frontend/foundation/foundation.tsx";

import { SceneDirectory, type Scene } from "./scenes.tsx";
const exhibits = [
  {
    id: "controls",
    title: "按钮与选择",
    keywords: "开关 单选 分段 底栏",
    path: "M8 6h8a6 6 0 0 1 0 12H8A6 6 0 0 1 8 6Zm8 3a3 3 0 1 0 0 6 3 3 0 1 0 0-6",
    components: ["Button", "Switch", "RadioCell", "SegmentedControl", "Toolbar"],
  },
  {
    id: "fields",
    title: "表单输入",
    keywords: "文本 多行 下拉 滑块 复选框 音量",
    path: "M4 5h16v14H4zM8 9h8M8 13h4",
    components: ["TextField", "TextAreaField", "SelectField", "RangeField", "Checkbox"],
  },
  {
    id: "composer",
    title: "悬浮输入栏",
    keywords: "消息 发送",
    path: "M3 4h18v13H10l-5 4v-4H3zM8 10h8",
    components: ["ComposerInput"],
  },
  {
    id: "feedback",
    title: "提示与弹窗",
    keywords: "确认 警告 操作菜单 通知",
    path: "M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M12 7v6m0 3v.2",
    components: ["Notice", "Alert", "ActionSheet"],
  },
  {
    id: "type",
    title: "文字与图标",
    keywords: "字号 排版 标签栏",
    path: "M3 18 9 5l6 13M5 14h8m2-5h6m-3 0v9",
    components: ["Text", "Icon", "TabBar"],
  },
  {
    id: "list",
    title: "列表与搜索",
    keywords: "空状态 搜索框 分组 单元格",
    path: "M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11",
    components: ["GroupedList", "ListCell", "ListIcon", "SearchField", "EmptyState"],
  },
  {
    id: "layout",
    title: "页面与导航",
    keywords: "安全区 顶栏 返回 导航栈",
    path: "M4 4h16v16H4zM4 9h16m-12 5h8",
    components: ["Page", "AppPage", "NavigationStack", "NavBar", "NavBarActionGroup", "SafeArea"],
  },
] as const satisfies readonly {
  id: string;
  title: string;
  keywords: string;
  path: string;
  components: readonly (keyof typeof Foundation)[];
}[];

export type Exhibit = (typeof exhibits)[number]["id"];
const names = exhibits.flatMap((item) => [...item.components]);
type Missing = Exclude<
  keyof typeof Foundation,
  (typeof names)[number] | "backAction" | "outsideBackLayer"
>;
const count: Missing extends never ? number : never = names.length;

const previews: Record<Exhibit, React.ReactNode> = {
  controls: (
    <>
      <rect x="18" y="16" width="46" height="26" rx="13" />
      <circle cx="51" cy="29" r="10" fill="var(--ios-row-surface)" />
      <circle cx="87" cy="29" r="12" />
      <path d="m81 29 4 4 8-9" stroke="var(--ios-row-surface)" strokeWidth="3" fill="none" />
    </>
  ),
  fields: (
    <>
      <rect
        x="15"
        y="12"
        width="90"
        height="22"
        rx="5"
        fill="var(--ios-row-surface)"
        stroke="currentColor"
      />
      <path d="M24 18v10m6-5h25M16 46h88" stroke="currentColor" strokeWidth="2" />
      <circle cx="74" cy="46" r="6" />
    </>
  ),
  composer: (
    <>
      <rect x="10" y="15" width="100" height="28" rx="14" fill="var(--ios-row-surface)" />
      <circle cx="95" cy="29" r="11" />
      <path
        d="M95 35V23m-5 5 5-5 5 5"
        stroke="var(--ios-row-surface)"
        strokeWidth="2"
        fill="none"
      />
      {[26, 35, 44].map((x) => (
        <circle key={x} cx={x} cy="29" r="2.5" />
      ))}
    </>
  ),
  feedback: (
    <>
      <rect x="22" y="7" width="76" height="44" rx="9" fill="var(--ios-row-surface)" />
      <path d="M44 18h32M34 25h52" stroke="currentColor" strokeWidth="3" />
      <path d="M22 33h76M60 33v18" stroke="currentColor" opacity=".4" />
      <path d="M35 42h12m26 0h12" stroke="currentColor" strokeWidth="4" />
    </>
  ),
  type: (
    <>
      <text x="21" y="44" fontSize="42" fontWeight="600">
        Aa
      </text>
      <path d="M90 10q0 12 12 12-12 0-12 12 0-12-12-12 12 0 12-12" />
    </>
  ),
  list: (
    <>
      {[9, 25, 41].map((y) => (
        <g key={y}>
          <rect x="20" y={y} width="10" height="10" rx="3" />
          <rect x="38" y={y + 3} width={y === 25 ? 44 : 62} height="4" rx="2" opacity=".65" />
        </g>
      ))}
    </>
  ),
  layout: (
    <>
      <rect
        x="27"
        y="6"
        width="66"
        height="46"
        rx="7"
        fill="var(--ios-row-surface)"
        stroke="currentColor"
      />
      <path d="M27 19h66M27 40h66M38 9l-4 4 4 3" stroke="currentColor" fill="none" />
      {[40, 60, 80].map((x) => (
        <circle key={x} cx={x} cy="46" r="3" />
      ))}
    </>
  ),
};

export function Showcase({
  onHome,
  open,
}: {
  onHome: () => void;
  open: (id: Exhibit | Scene) => void;
}) {
  const [query, setQuery] = useState("");
  const [section, setSection] = useState("components");
  const [grid, setGrid] = useState(true);
  const term = query.trim().toLowerCase();
  const results = exhibits.filter((item) =>
    [item.title, item.keywords, ...item.components].some((word) =>
      word.toLowerCase().includes(term),
    ),
  );
  return (
    <Page
      navBar={
        <NavBar
          title="Showcase"
          back={{ label: "主屏幕", onClick: onHome }}
          right={
            section === "components" &&
            !term && <Button onClick={() => setGrid(!grid)}>{grid ? "列表" : "网格"}</Button>
          }
        />
      }
    >
      <SegmentedControl
        label="浏览方式"
        hideLabel
        options={[
          { value: "components", label: "组件" },
          { value: "scenes", label: "场景" },
        ]}
        value={section}
        onValueChange={setSection}
      />
      {section === "scenes" ? (
        <SceneDirectory open={open} />
      ) : (
        <>
          <SearchField
            label="搜索组件"
            placeholder="搜索组件名或用途"
            value={query}
            onChange={setQuery}
          />
          {grid && !term ? (
            <section className="foundation-gallery">
              <Text role="caption">
                {count} 个组件 · {exhibits.length} 组示例
              </Text>
              <div className="foundation-grid">
                {exhibits.map((item) => (
                  <Button
                    className="foundation-tile"
                    key={item.id}
                    aria-label={item.title}
                    onClick={() => open(item.id)}
                  >
                    <svg aria-hidden="true" viewBox="0 0 120 58">
                      {previews[item.id]}
                    </svg>
                    <Text>{item.title}</Text>
                  </Button>
                ))}
              </div>
            </section>
          ) : results.length ? (
            <GroupedList
              title={term ? "匹配的示例" : count + " 个组件 · " + exhibits.length + " 组示例"}
            >
              {results.map((item) => (
                <ListCell
                  key={item.id}
                  title={item.title}
                  label={item.title}
                  leading={<ListIcon path={item.path} tint="var(--ios-blue)" />}
                  subtitle={item.components.join(" · ")}
                  onClick={() => open(item.id)}
                />
              ))}
            </GroupedList>
          ) : (
            <EmptyState title="没有匹配的组件" icon="∅">
              试试「开关」或「Switch」
            </EmptyState>
          )}
        </>
      )}
    </Page>
  );
}

export function FeedbackDemo({ active, onBack }: { active: boolean; onBack: () => void }) {
  const [panel, setPanel] = useState<"alert" | "sheet" | null>(null);
  const [saved, setSaved] = useState(true);
  function finish(value: boolean) {
    setSaved(value);
    setPanel(null);
  }
  return (
    <>
      <AppPage title="提示与弹窗" back={{ label: "组件", onClick: onBack }} inert={panel !== null}>
        <GroupedList title="Notice">
          <Notice tone={saved ? "info" : "warning"}>
            {saved ? "已收藏这张示例卡片" : "这张示例卡片已移出收藏"}
          </Notice>
        </GroupedList>
        <GroupedList title="Alert · ActionSheet" description="操作只影响当前示例。">
          <ListCell title="确认弹窗" onClick={() => setPanel("alert")} />
          <ListCell title="操作菜单" onClick={() => setPanel("sheet")} />
        </GroupedList>
      </AppPage>
      {panel === "alert" && (
        <Alert
          title={saved ? "移出收藏？" : "加入收藏？"}
          active={active}
          onDismiss={() => setPanel(null)}
          actions={[
            { label: "取消", onClick: () => setPanel(null) },
            {
              label: saved ? "移出" : "收藏",
              destructive: saved,
              primary: !saved,
              onClick: () => finish(!saved),
            },
          ]}
        >
          确认后，页面上的提示会随之更新。
        </Alert>
      )}
      {panel === "sheet" && (
        <ActionSheet
          label="示例卡片"
          active={active}
          onDismiss={() => setPanel(null)}
          actions={[
            { label: "加入收藏", disabled: saved, onClick: () => finish(true) },
            {
              label: "移出收藏",
              disabled: !saved,
              destructive: true,
              onClick: () => finish(false),
            },
          ]}
        />
      )}
    </>
  );
}

const tabs = [
  { name: "文字", icon: "Aa" },
  { name: "图标", icon: "☆" },
] as const;
export function TypeDemo({ onBack }: { onBack: () => void }) {
  const [tab, setTab] = useState<"文字" | "图标">("文字");
  return (
    <Page
      navBar={<NavBar title="文字与图标" back={{ label: "组件", onClick: onBack }} />}
      footer={
        <TabBar<"文字" | "图标"> label="展示内容" items={tabs} value={tab} onSelect={setTab} />
      }
    >
      {tab === "文字" ? (
        <GroupedList title="Text" description="切换底部 TabBar 查看图标。">
          <ListCell title={<Text role="display">09:41</Text>} subtitle="display" />
          <ListCell title={<Text>早安，今天是星期五。</Text>} subtitle="body" />
          <ListCell title={<Text role="caption">更新于 5 分钟前</Text>} subtitle="caption" />
        </GroupedList>
      ) : (
        <GroupedList title="Icon">
          <ListCell title="普通图标" leading={<Icon>☆</Icon>} />
          <ListCell title="应用图标" leading={<Icon appearance="app">Aa</Icon>} />
          <ListCell title="分页圆点" leading={<Icon appearance="page-dot" />} />
        </GroupedList>
      )}
    </Page>
  );
}

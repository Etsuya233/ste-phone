import { Toolbar } from "../../../frontend/foundation/toolbar.tsx";
import { NavigationStack } from "../../../frontend/foundation/navigation-stack.tsx";
import { AppPage } from "../../../frontend/foundation/app-page.tsx";
import { ComposerInput } from "../../../frontend/foundation/composer-input.tsx";
import { Checkbox } from "../../../frontend/foundation/checkbox.tsx";
import { TextField } from "../../../frontend/foundation/text-field.tsx";
import { TextAreaField } from "../../../frontend/foundation/text-area-field.tsx";
import { SelectField } from "../../../frontend/foundation/select-field.tsx";
import { RangeField } from "../../../frontend/foundation/range-field.tsx";
import { Notice } from "../../../frontend/foundation/notice.tsx";
import { useRef, useState } from "react";
import { Button } from "../../../frontend/foundation/button.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import { Switch } from "../../../frontend/foundation/switch.tsx";
import { SegmentedControl } from "../../../frontend/foundation/segmented-control.tsx";
import {
  NavBarActionGroup,
  RadioCell,
  SearchField,
  EmptyState,
  ListIcon,
} from "../../../frontend/foundation/foundation.tsx";
import { Showcase, FeedbackDemo, TypeDemo, type Exhibit } from "./showcase.tsx";
import { ThemeSwitcher } from "./theme-preview.tsx";
import { ScenePage, type Scene } from "./scenes.tsx";
type Route = Scene | Exhibit | "root" | "detail" | "nested";
export function FoundationApp({ onHome, active }: { onHome: () => void; active: boolean }) {
  return (
    <>
      <ThemeSwitcher active={active} />
      <NavigationStack<Route> initialRoutes={["root"]} active={active}>
        {(route, navigation) => {
          const onBack = navigation.pop;
          switch (route) {
            case "root":
              return <Showcase onHome={onHome} open={navigation.push} />;
            case "composer":
              return <ComposerDemo onBack={onBack} />;
            case "feedback":
              return <FeedbackDemo active={active} onBack={onBack} />;
            case "type":
              return <TypeDemo onBack={onBack} />;
            case "fields":
              return (
                <AppPage title="表单输入" back={{ label: "组件", onClick: onBack }}>
                  <FieldDemo />
                </AppPage>
              );
            case "controls":
              return <Controls onBack={onBack} />;
            case "layout":
              return <LayoutDemo onBack={onBack} onDetail={() => navigation.push("detail")} />;
            case "list":
              return <ListDemo onBack={onBack} onDetail={() => navigation.push("detail")} />;
            case "detail":
            case "nested":
              return (
                <AppPage
                  title={route === "detail" ? "导航详情" : "下一层"}
                  back={{ label: "返回", onClick: navigation.pop }}
                >
                  <GroupedList
                    title="页面保留"
                    description="返回后，上一页的滚动位置和控件状态保持。"
                  >
                    <ListCell title="当前层级" value={route === "detail" ? "第三层" : "第四层"} />
                    {route === "detail" ? (
                      <ListCell title="进入下一层" onClick={() => navigation.push("nested")} />
                    ) : (
                      <ListCell title="返回详情" onClick={navigation.pop} />
                    )}
                  </GroupedList>
                </AppPage>
              );
            default:
              return <ScenePage scene={route} active={navigation.current} onBack={onBack} />;
          }
        }}
      </NavigationStack>
    </>
  );
}

const ranges = [
  { value: "daily", label: "今天" },
  { value: "weekly", label: "本周" },
  { value: "unavailable", label: "不可选", disabled: true },
  { value: "all", label: "全部" },
];
function Controls({ onBack }: { onBack: () => void }) {
  const [mode, setMode] = useState("响铃");
  const [enabled, setEnabled] = useState(true);
  const [segment, setSegment] = useState("daily");
  const [footerCount, setFooterCount] = useState(0);
  return (
    <AppPage
      title="按钮与选择"
      back={{ label: "组件", onClick: onBack }}
      footer={
        <Toolbar className="foundation-app-footer">
          <Button onClick={onBack}>返回</Button>
          <output>{footerCount > 0 && `已执行 ${footerCount} 次`}</output>
          <Button onClick={() => setFooterCount(footerCount + 1)}>底栏操作</Button>
        </Toolbar>
      }
    >
      <ButtonDemo />
      <GroupedList title="单选">
        <RadioCell
          name="mode"
          title="响铃"
          checked={mode === "响铃"}
          onSelect={() => setMode("响铃")}
        />
        <RadioCell
          name="mode"
          title="静音"
          checked={mode === "静音"}
          onSelect={() => setMode("静音")}
        />
      </GroupedList>
      <GroupedList title="开关" description="开关使用原生复选框，支持 Tab 与空格。">
        <Switch label="接收消息提醒" checked={enabled} onCheckedChange={setEnabled} />
        <Switch label="禁用的开启状态" checked disabled onCheckedChange={() => {}} />
        <Switch label="禁用的关闭状态" checked={false} disabled onCheckedChange={() => {}} />
        <ListCell title="提醒状态" value={enabled ? "开启" : "关闭"} />
        <ListCell
          title="列表内开关"
          accessory={<Switch label="提醒" checked={enabled} onCheckedChange={setEnabled} />}
        />
      </GroupedList>
      <GroupedList title="分段选择">
        <SegmentedControl
          label="查看范围"
          value={segment}
          onValueChange={setSegment}
          options={ranges}
        />
        <ListCell title="当前选择" value={ranges.find((item) => item.value === segment)!.label} />
      </GroupedList>
    </AppPage>
  );
}

function LayoutDemo({ onBack, onDetail }: { onBack: () => void; onDetail: () => void }) {
  const [showNav, setShowNav] = useState(true);
  const [showFooter, setShowFooter] = useState(true);
  const [longTitle, setLongTitle] = useState(false);
  return (
    <Page
      navBar={
        showNav ? (
          <NavBar
            title={longTitle ? "很长的导航标题用于检查操作区域" : "页面与导航"}
            back={{ label: "组件", onClick: onBack }}
            right={
              <NavBarActionGroup label="布局操作">
                <Button onClick={() => setLongTitle(!longTitle)}>标题</Button>
                <Button onClick={() => setShowFooter(!showFooter)}>底栏</Button>
              </NavBarActionGroup>
            }
          />
        ) : undefined
      }
      footer={
        showFooter ? (
          <Toolbar>
            <Button onClick={onBack}>返回目录</Button>
            <Button onClick={onDetail}>下一页</Button>
          </Toolbar>
        ) : undefined
      }
    >
      <GroupedList title="页面布局" description="隐藏底栏后，Page 会在屏幕底部显示 SafeArea。">
        <Switch label="显示导航栏" checked={showNav} onCheckedChange={setShowNav} />
        <Switch
          label="测试长标题"
          disabled={!showNav}
          checked={longTitle}
          onCheckedChange={setLongTitle}
        />
        <Switch label="显示底栏" checked={showFooter} onCheckedChange={setShowFooter} />
      </GroupedList>
      <GroupedList title="导航栈">
        <ListCell title="进入导航详情" onClick={onDetail} />
        <ListCell title="返回目录" onClick={onBack} />
      </GroupedList>
    </Page>
  );
}

function ListDemo({ onBack, onDetail }: { onBack: () => void; onDetail: () => void }) {
  const [rowCount, setRowCount] = useState(0);
  const [query, setQuery] = useState("");
  const items = ["收件箱", "已发送", "草稿箱"].filter((name) => name.includes(query.trim()));
  return (
    <AppPage title="列表与搜索" back={{ label: "组件", onClick: onBack }}>
      <SearchField label="搜索邮箱" value={query} onChange={setQuery} />
      {items.length ? (
        <GroupedList title="邮箱">
          {items.map((name) => (
            <ListCell
              key={name}
              leading={<ListIcon tint="var(--ios-blue)" path="M3 5h18v14H3zM3 6l9 7 9-7" />}
              title={name}
            />
          ))}
        </GroupedList>
      ) : (
        <EmptyState title="没有找到邮箱" icon="∅">
          <Button onClick={() => setQuery("")}>显示全部</Button>
        </EmptyState>
      )}
      <GroupedList
        title="列表与详情"
        description="静态行可放独立操作控件，点击行保留原生按钮语义。"
      >
        <ListCell
          title="点按查看详情"
          subtitle="副文案描述这行的操作"
          value="可打开"
          onClick={onDetail}
        />
        <ListCell
          title="这是一段非常长的单元格主文案，用于检查文字在窄屏中换行且不会挤出右侧的内容"
          subtitle="副文案也可以有较长的说明，保持自然换行"
          value="较长的尾部值也可换行"
        />
        <ListCell
          title="静态行"
          subtitle={rowCount ? `已执行 ${rowCount} 次` : undefined}
          accessory={<Button onClick={() => setRowCount(rowCount + 1)}>操作</Button>}
        />
        <ListCell title="禁用点击行" disabled onClick={() => {}} />
      </GroupedList>
    </AppPage>
  );
}
function FieldDemo() {
  const [title, setTitle] = useState("午间休息");
  const [sound, setSound] = useState("轻铃");
  const [volume, setVolume] = useState(50);
  const [vibrate, setVibrate] = useState(true);
  const [note, setNote] = useState("");
  return (
    <>
      <GroupedList title="表单" description="仅预览提醒效果，离开应用后清空。">
        <TextField
          label="提醒名称"
          value={title}
          required
          error={title.trim() ? undefined : "请填写提醒名称"}
          onChange={(event) => setTitle(event.target.value)}
        />
        <TextAreaField
          label="备注"
          value={note}
          rows={2}
          showCount
          maxLength={80}
          onChange={(event) => setNote(event.target.value)}
        />
        <SelectField label="铃声" value={sound} onChange={(event) => setSound(event.target.value)}>
          <option>轻铃</option>
          <option>波纹</option>
          <option>木琴</option>
        </SelectField>
        <RangeField
          label="音量"
          min={0}
          max={100}
          step={5}
          value={volume}
          valueText={volume + "%"}
          onValueChange={setVolume}
        />
        <Checkbox checked={vibrate} onCheckedChange={setVibrate}>
          振动
        </Checkbox>
      </GroupedList>
      {title.trim() && (
        <Notice tone={volume === 0 && !vibrate ? "warning" : "info"}>
          {title.trim()} · {volume ? sound + " " + volume + "%" : "静音"} ·{" "}
          {vibrate ? "振动" : "无振动"}
          {note.trim() && "\n" + note.trim()}
        </Notice>
      )}
    </>
  );
}

function ButtonDemo() {
  const [action, setAction] = useState({ label: "", count: 0 });
  function press(label: string) {
    setAction({ label, count: action.label === label ? action.count + 1 : 1 });
  }
  return (
    <GroupedList
      title="按钮"
      description={
        <output>
          {action.count ? `${action.label}按钮已执行 ${action.count} 次` : "点按按钮查看效果"}
        </output>
      }
    >
      <div className="foundation-app-buttons">
        <Button onClick={() => press("普通")}>普通</Button>
        <Button variant="filled" onClick={() => press("填充")}>
          填充
        </Button>
        <Button variant="danger" onClick={() => press("危险")}>
          危险
        </Button>
        <Button variant="filled" disabled>
          禁用
        </Button>
      </div>
    </GroupedList>
  );
}

function ComposerDemo({ onBack }: { onBack: () => void }) {
  const input = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState("");
  const [sent, setSent] = useState<string[]>([]);
  return (
    <Page
      navBar={<NavBar title="悬浮输入栏" back={{ label: "组件", onClick: onBack }} />}
      footerLayout="floating"
      footer={
        <Toolbar
          variant="composer"
          onSubmit={(event) => {
            event.preventDefault();
            if (draft.trim()) {
              setSent([draft.trim(), ...sent]);
              setDraft("");
            }
          }}
        >
          <ComposerInput
            ref={input}
            submitOnEnter
            aria-label="示例文本"
            placeholder="输入示例文本"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="submit" variant="filled" disabled={!draft.trim()}>
            发送
          </Button>
        </Toolbar>
      }
    >
      <GroupedList title="发送预览" description="仅在本页展示，返回后清空。">
        {sent.length === 0 ? (
          <ListCell title="还没有消息" />
        ) : (
          sent.map((message, i) => <ListCell key={sent.length - i} title={message} />)
        )}
      </GroupedList>
    </Page>
  );
}

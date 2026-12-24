import { useRef, useState } from "react";
import {
  AppPage,
  Button,
  GroupedList,
  ListCell,
  ListIcon,
  Switch,
  RadioCell,
  TextField,
  TextAreaField,
  SelectField,
  Notice,
  Toolbar,
  ComposerInput,
  EmptyState,
  SegmentedControl,
  ActionSheet,
  Alert,
  Page,
  NavBar,
} from "../../../frontend/foundation/foundation.tsx";

const scenes = [
  {
    id: "preferences",
    title: "消息设置",
    detail: "混合列表、开关与单选",
    path: "M4 7h4m4 0h8M4 17h9m4 0h3M8 4h4v6H8zM13 14h4v6h-4z",
  },
  {
    id: "chat",
    title: "聊天对话",
    detail: "消息气泡与悬浮输入栏",
    path: "M3 4h18v13H10l-5 4v-4H3zM8 10h8",
  },
  {
    id: "editor",
    title: "编辑日程",
    detail: "表单校验、选择与保存",
    path: "M4 5h9M4 5v15h15v-9M9 15l1-4L19 2l3 3-9 9z",
  },
  {
    id: "article",
    title: "活动详情",
    detail: "长文、收藏与操作菜单",
    path: "M5 3h14v18H5zM9 8h6M9 12h6M9 16h4",
  },
  {
    id: "states",
    title: "收件箱",
    detail: "空状态、加载与重试",
    path: "M3 14l4-9h10l4 9v5H3zM3 14h6l1 2h4l1-2h6",
  },
  {
    id: "dialogs",
    title: "清理草稿",
    detail: "操作菜单与二次确认",
    path: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  },
] as const;
export type Scene = (typeof scenes)[number]["id"];
export function SceneDirectory({ open }: { open: (id: Scene) => void }) {
  return (
    <GroupedList
      title="场景预览"
      description="示例数据仅在当前页面有效。顶部切换主题不会修改系统设置。"
    >
      {scenes.map((item) => (
        <ListCell
          key={item.id}
          title={item.title}
          label={item.title}
          subtitle={item.detail}
          leading={<ListIcon path={item.path} tint="var(--ios-blue)" />}
          onClick={() => open(item.id)}
        />
      ))}
    </GroupedList>
  );
}
type Back = { onBack: () => void };
export function ScenePage({ scene, active, onBack }: { scene: Scene; active: boolean } & Back) {
  const back = { label: "场景", onClick: onBack };
  switch (scene) {
    case "chat":
      return <Chat onBack={onBack} />;
    case "editor":
      return <Editor onBack={onBack} />;
    case "article":
      return <Article active={active} onBack={onBack} />;
    case "dialogs":
      return <Drafts active={active} onBack={onBack} />;
    case "preferences":
      return (
        <AppPage title="消息设置" back={back}>
          <Preferences />
        </AppPage>
      );
    case "states":
      return (
        <AppPage title="收件箱" back={back}>
          <Inbox />
        </AppPage>
      );
  }
}

function Preferences() {
  const [enabled, setEnabled] = useState(true);
  const [vibrate, setVibrate] = useState(false);
  const [scope, setScope] = useState("仅联系人");
  return (
    <>
      <GroupedList title="通知" description="静音时仍可在收件箱查看消息。">
        <Switch label="允许通知" checked={enabled} onCheckedChange={setEnabled} />
        <Switch
          label="振动提醒"
          checked={vibrate}
          disabled={!enabled}
          onCheckedChange={setVibrate}
        />
        <ListCell title="提醒方式" value={enabled ? (vibrate ? "声音与振动" : "声音") : "静音"} />
      </GroupedList>
      <GroupedList title="预览范围">
        {["所有人", "仅联系人", "不显示内容"].map((name) => (
          <RadioCell
            key={name}
            title={name}
            name="preview-scope"
            checked={scope === name}
            onSelect={() => setScope(name)}
            disabled={!enabled}
          />
        ))}
      </GroupedList>
    </>
  );
}

function Chat({ onBack }: Back) {
  const [messages, setMessages] = useState([
    "明天一起去看展吗？",
    "好啊，几点见？",
    "下午两点，北门见。我带上相机，回来时可以沿河走一段。",
  ]);
  const [text, setText] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  return (
    <Page
      contentRef={scroll}
      navBar={<NavBar title="小满" back={{ label: "场景", onClick: onBack }} />}
      footerLayout="floating"
      footer={
        <Toolbar
          variant="composer"
          onSubmit={(event) => {
            event.preventDefault();
            if (!text.trim()) {
              return;
            }
            setMessages([...messages, text.trim()]);
            setText("");
            input.current!.focus();
            requestAnimationFrame(() => {
              if (scroll.current) {
                scroll.current.scrollTop = scroll.current.scrollHeight;
              }
            });
          }}
        >
          <ComposerInput
            aria-label="消息"
            placeholder="输入消息"
            submitOnEnter
            value={text}
            ref={input}
            onChange={(e) => setText(e.target.value)}
          />
          <Button type="submit" variant="filled" disabled={!text.trim()}>
            发送
          </Button>
        </Toolbar>
      }
    >
      <div className="foundation-chat" role="log" aria-label="示例对话">
        <span>今天 14:20</span>
        {messages.map((message, i) => (
          <p key={i} data-own={i === 1 || i >= 3}>
            {message}
          </p>
        ))}
      </div>
    </Page>
  );
}

function Editor({ onBack }: Back) {
  const [title, setTitle] = useState("周末看展");
  const [time, setTime] = useState("14:00");
  const [note, setNote] = useState("在北门集合，记得带相机。");
  const [saved, setSaved] = useState(false);
  return (
    <AppPage title="编辑日程" back={{ label: "场景", onClick: onBack }}>
      <form
        onChange={() => setSaved(false)}
        onSubmit={(e) => {
          e.preventDefault();
          setSaved(true);
        }}
      >
        <GroupedList title="明天">
          <TextField
            label="日程名称"
            value={title}
            error={!title.trim() ? "请填写日程名称" : undefined}
            onChange={(e) => setTitle(e.target.value)}
          />
          <SelectField label="开始时间" value={time} onChange={(e) => setTime(e.target.value)}>
            {["10:00", "14:00", "16:00"].map((hour) => (
              <option key={hour}>{hour}</option>
            ))}
          </SelectField>
          <TextAreaField
            label="备注"
            rows={3}
            value={note}
            showCount
            maxLength={120}
            onChange={(e) => setNote(e.target.value)}
          />
        </GroupedList>
        <Toolbar variant="action">
          <Button variant="filled" type="submit" disabled={!title.trim() || saved}>
            保存日程
          </Button>
        </Toolbar>
        {saved && (
          <Notice tone="success">
            已保存到示例日程 · {time} {title}
          </Notice>
        )}
      </form>
    </AppPage>
  );
}

function Inbox() {
  const [view, setView] = useState("空白");
  return (
    <>
      <SegmentedControl
        label="预览状态"
        options={["空白", "加载中", "失败"].map((label) => ({ label, value: label }))}
        value={view}
        onValueChange={setView}
      />
      {view === "失败" ? (
        <EmptyState title="无法加载邮件" error retry={() => setView("空白")}>
          请检查连接后重试。
        </EmptyState>
      ) : view === "加载中" ? (
        <EmptyState title="正在收取邮件" icon={<progress aria-label="加载中" />} />
      ) : (
        <EmptyState title="暂无邮件" icon="✉">
          收到的邮件会显示在这里。
        </EmptyState>
      )}
    </>
  );
}

function Article({ active, onBack }: Back & { active: boolean }) {
  const [menu, setMenu] = useState(false);
  const [saved, setSaved] = useState(false);
  return (
    <>
      <Page
        inert={menu}
        navBar={
          <NavBar
            title="活动详情"
            back={{ label: "场景", onClick: onBack }}
            right={<Button onClick={() => setMenu(true)}>更多</Button>}
          />
        }
      >
        <article className="foundation-story">
          <small>城市漫步 · 摄影展</small>
          <h2>沿河而行，寻找城市的另一面</h2>
          <p>桥下的水面映着一排旧仓库。傍晚五点，阳光越过屋顶，刚好照到对岸的轮渡站。</p>
          <p>
            这次展览收录了十二位摄影师沿河步行时拍下的照片。从清晨第一班渡船，到夜里最后一家打烊的面馆，每一段路都有自己的时间表。
          </p>
          <h3>参观路线</h3>
          <p>
            从北门进入，沿长廊走到一号展厅。靠窗的墙上挂着一张手绘地图，蓝线连接了照片里的全部取景点。
          </p>
          <p>
            二楼的放映室每半小时播放一次短片。离开展厅后，顺着石阶走到河堤，向西步行十分钟就能看到照片中的老码头。
          </p>
        </article>
        <GroupedList title="参观信息">
          <ListCell title="开放时间" value="10:00 – 18:00" />
          <ListCell title="地点" value="滨河美术馆" />
          <Switch label="收藏活动" checked={saved} onCheckedChange={setSaved} />
        </GroupedList>
      </Page>
      {menu && (
        <ActionSheet
          active={active}
          label="活动操作"
          onDismiss={() => setMenu(false)}
          actions={[
            {
              label: saved ? "取消收藏" : "加入收藏",
              onClick: () => {
                setSaved(!saved);
                setMenu(false);
              },
            },
          ]}
        />
      )}
    </>
  );
}

function Drafts({ active, onBack }: Back & { active: boolean }) {
  const [panel, setPanel] = useState<"sheet" | "confirm" | null>(null);
  const [removed, setRemoved] = useState(false);
  const close = () => setPanel(null);
  return (
    <>
      <AppPage title="清理草稿" back={{ label: "场景", onClick: onBack }} inert={panel !== null}>
        {removed ? (
          <EmptyState title="草稿已清空">
            <Button onClick={() => setRemoved(false)}>恢复示例</Button>
          </EmptyState>
        ) : (
          <GroupedList title="草稿箱">
            <ListCell title="看展的约定" subtitle="明天下午两点，北门见。" />
            <ListCell title="管理草稿" onClick={() => setPanel("sheet")} />
          </GroupedList>
        )}
      </AppPage>
      {panel === "sheet" && (
        <ActionSheet
          active={active}
          label="管理草稿"
          onDismiss={close}
          actions={[{ label: "清空草稿", destructive: true, onClick: () => setPanel("confirm") }]}
        />
      )}
      {panel === "confirm" && (
        <Alert
          active={active}
          title="清空草稿？"
          onDismiss={close}
          actions={[
            { label: "取消", onClick: close },
            {
              label: "清空",
              destructive: true,
              onClick: () => {
                setRemoved(true);
                close();
              },
            },
          ]}
        >
          这会移除当前示例中的一条草稿。
        </Alert>
      )}
    </>
  );
}

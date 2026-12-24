import { useSyncExternalStore } from "react";
import { AppPage } from "../../../frontend/foundation/app-page.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell, ListIcon } from "../../../frontend/foundation/list-cell.tsx";
import type { Navigation } from "../../../frontend/foundation/navigation-stack.tsx";
import type { ChatBackupStorage } from "../chat-backup.ts";
import { systemThemeCatalog } from "../public.ts";
import type { PhoneSettingsService } from "../settings-service.ts";
import type { SettingsRoute } from "./settings-app.tsx";

export function SettingsHome({
  settings,
  navigation,
  chatBackupStorage,
  onHome,
}: {
  settings: PhoneSettingsService;
  navigation: Navigation<SettingsRoute>;
  chatBackupStorage?: ChatBackupStorage;
  onHome: () => void;
}) {
  const saved = useSyncExternalStore(settings.subscribe, settings.getState);
  const appearance = settings.appearance.getSnapshot();
  const accent = systemThemeCatalog[appearance.systemStyle].accents?.find(
    ({ id }) => id === appearance.accentColor,
  );
  const { systemAnimations, appLimit } = saved.performance;
  const model = saved.modelConnections.find(({ id }) => id === saved.defaultModelConnectionId);
  const providers = { openai: "OpenAI", elevenlabs: "ElevenLabs", "ste-voice": "STE Voice" };

  function link(
    title: string,
    icon: keyof typeof icons,
    tint: string,
    detail: string,
    route: SettingsRoute,
  ) {
    return (
      <ListCell
        leading={<ListIcon path={icons[icon]} tint={tint} />}
        title={title}
        label={title}
        subtitle={detail}
        onClick={() => navigation.push(route)}
      />
    );
  }
  return (
    <AppPage
      className="settings-home"
      title="设置"
      largeTitle="设置"
      back={{ label: "主屏幕", onClick: onHome }}
    >
      <GroupedList>
        {link(
          "外观",
          "appearance",
          "#007aff",
          [appearance.colorScheme === "dark" ? "深色" : "浅色", accent?.label]
            .filter(Boolean)
            .join(" · "),
          { page: "appearance" },
        )}
        {link(
          "性能",
          "performance",
          "#34b759",
          [
            systemAnimations ? "动画已开启" : "动画已关闭",
            appLimit === null ? "应用数量不限" : "最多 " + appLimit + " 个应用",
          ].join(" · "),
          { page: "performance" },
        )}
        {link(
          "壁纸",
          "wallpaper",
          "#00afc7",
          (saved.wallpaper.kind === "gradient" ? "默认渐变" : "自定义图片") +
            (saved.blur ? " · 模糊" : ""),
          { page: "wallpapers" },
        )}
      </GroupedList>
      <GroupedList>
        {link("模型连接", "model", "#5856d6", model?.name ?? "未选择默认连接", {
          page: "connections",
        })}
        {link(
          "语音连接",
          "speech",
          "#ff375f",
          settings.getSpeechConnection()
            ? providers[saved.speechProvider ?? "openai"]
            : "未配置语音服务",
          { page: "speech" },
        )}
        {link("ST 接入", "plug", "#ff9500", "当前聊天的宏绑定", { page: "phone-context" })}
        {chatBackupStorage &&
          link("聊天数据", "data", "#81818a", "导出与恢复备份", {
            page: "chat-data",
            storage: chatBackupStorage,
          })}
      </GroupedList>
    </AppPage>
  );
}

const icons = {
  appearance: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 3v18m0-12 4-4m-4 10 8-8m-7 14 8-8",
  performance:
    "M4 19a10 10 0 1 1 16 0ZM12 5v2M5 9l2 1m12-1-2 1m-5 5 4-5m-3 5a1 1 0 1 1-2 0 1 1 0 1 1 2 0",
  wallpaper: "M3 4h18v16H3zM3 16l6-6 6 6 3-3 3 3M17 9a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0",
  model: "M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5m-9 5v10",
  speech: "M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4",
  plug: "M8 3v5m8-5v5M5 8h14v3a7 7 0 0 1-14 0zM12 18v4",
  data: "M4 7a8 3 0 1 0 16 0 8 3 0 1 0-16 0v10a8 3 0 0 0 16 0V7m-16 5a8 3 0 0 0 16 0",
};

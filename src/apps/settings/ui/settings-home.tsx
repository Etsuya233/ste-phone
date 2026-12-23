import { AppPage } from "../../../frontend/foundation/app-page.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import type { Navigation } from "../../../frontend/foundation/navigation-stack.tsx";
import type { ChatBackupStorage } from "../chat-backup.ts";
import type { SettingsRoute } from "./settings-app.tsx";

export function SettingsHome({
  navigation,
  chatBackupStorage,
  onHome,
}: {
  navigation: Navigation<SettingsRoute>;
  chatBackupStorage?: ChatBackupStorage;
  onHome: () => void;
}) {
  return (
    <AppPage title="设置" largeTitle="设置" back={{ label: "主屏幕", onClick: onHome }}>
      <GroupedList>
        <ListCell
          leading={<SettingsIcon name="appearance" />}
          title="外观"
          onClick={() => navigation.push({ page: "appearance" })}
        />
        <ListCell
          leading={<SettingsIcon name="performance" />}
          title="性能"
          onClick={() => navigation.push({ page: "performance" })}
        />
        <ListCell
          leading={<SettingsIcon name="wallpaper" />}
          title="壁纸"
          onClick={() => navigation.push({ page: "wallpapers" })}
        />
      </GroupedList>
      <GroupedList>
        <ListCell
          leading={<SettingsIcon name="model" />}
          title="模型连接"
          onClick={() => navigation.push({ page: "connections" })}
        />
        <ListCell
          leading={<SettingsIcon name="speech" />}
          title="语音连接"
          onClick={() => navigation.push({ page: "speech" })}
        />
        <ListCell
          leading={<SettingsIcon name="plug" />}
          title="ST 接入"
          onClick={() => navigation.push({ page: "phone-context" })}
        />
        {chatBackupStorage && (
          <ListCell
            leading={<SettingsIcon name="data" />}
            title="聊天数据"
            onClick={() => navigation.push({ page: "chat-data", storage: chatBackupStorage })}
          />
        )}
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

function SettingsIcon({ name }: { name: keyof typeof icons }) {
  return (
    <svg aria-hidden="true" className="settings-row-icon" viewBox="0 0 24 24">
      <path d={icons[name]} />
    </svg>
  );
}

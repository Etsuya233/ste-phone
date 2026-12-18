import type { ChatBackupStorage } from "../apps/settings/chat-backup.ts";
import type { BrowserService } from "../apps/browser/browser-service.ts";
import type { CampusService } from "../apps/campus-community/campus-service.ts";
import type { MindReaderService } from "../apps/mind-reader/game-service.ts";
import type { DiaryService } from "../apps/diary/diary-service.ts";
import { isDiaryImageTaskRunning, isDiaryRunning } from "../apps/diary/diary.ts";
import type { MapService } from "../apps/map/map-service.ts";
import type { WechatService } from "../apps/wechat/wechat-service.ts";
import { wechatChatWriteBusy } from "../apps/wechat/ui/wechat-chat-writing.ts";

export function guardChatDataRestore(
  storage: ChatBackupStorage | undefined,
  apps: {
    wechat: WechatService;
    map: MapService;
    diary: DiaryService;
    browser: BrowserService;
    campus: CampusService;
    reader: MindReaderService;
  },
): (ChatBackupStorage & { assertAppsIdle(): void }) | undefined {
  if (!storage) {
    return;
  }
  function assertAppsIdle() {
    const browser = apps.browser.getSnapshot();
    const diary = apps.diary.getSnapshot();
    const campus = apps.campus.getSnapshot();
    const { phase: gamePhase, wakeScheduled } = apps.reader.getSnapshot();
    const status: [string, boolean][] = [
      ["微信", wechatChatWriteBusy(apps.wechat.getSnapshot())],
      ["剧情地图", apps.map.getSnapshot().status !== "idle"],
      ["日记", isDiaryRunning(diary.generation) || isDiaryImageTaskRunning(diary.imageTask)],
      ["浏览器", browser.generation !== null || browser.saving !== null],
      ["Twitter", campus.phase === "generating" || campus.phase === "saving"],
      [
        "读心术",
        !apps.reader.canQuit() ||
          wakeScheduled ||
          (gamePhase !== "idle" && gamePhase !== "loading"),
      ],
    ];
    const busyApps = status.filter(([, busy]) => busy).map(([name]) => name);
    if (busyApps.length) {
      throw new Error(`${busyApps.join("、")}有任务正在运行，请先停止或等待完成，再恢复备份。`);
    }
  }
  return {
    assertAppsIdle,
    readSavedPhone: storage.readSavedPhone,
    replaceSavedPhone: (target, replacement) =>
      storage.replaceSavedPhone(target, replacement, assertAppsIdle),
  };
}

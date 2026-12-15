import { useContext, useState, useSyncExternalStore } from "react";
import { AppLimitPreview } from "../../../frontend/device/app-lifecycle.ts";
import { Alert } from "../../../frontend/foundation/alert.tsx";
import { validateAppLimit } from "../settings-migrations.ts";
import type { PerformanceSettings } from "../public.ts";
import { Button } from "../../../frontend/foundation/button.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
import { Switch } from "../../../frontend/foundation/switch.tsx";
import { TextField } from "../../../frontend/foundation/text-field.tsx";

export function PerformancePage({
  performance,
  active,
  onBack,
}: {
  performance: PerformanceSettings;
  active: boolean;
  onBack: () => void;
}) {
  const saved = useSyncExternalStore(performance.subscribe, performance.getSnapshot);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState("");
  const savedLimit = saved.appLimit === null ? "" : String(saved.appLimit);
  const limitText = draft ?? savedLimit;
  const preview = useContext(AppLimitPreview)!;
  const [confirming, setConfirming] = useState(false);
  const limit = limitText === "" ? null : Number(limitText);
  const affected = confirming ? preview(limit) : [];

  function saveLimit() {
    saveSetting(() => {
      validateAppLimit(limit);
      if (!confirming && preview(limit).length) {
        setConfirming(true);
        return;
      }
      setConfirming(false);
      performance.setAppLimit(limit);
      setDraft(null);
    });
  }

  function saveSetting(save: () => void) {
    try {
      save();
      setError("");
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  return (
    <>
      <Page
        inert={confirming}
        navBar={<NavBar title="性能" back={{ label: "设置", onClick: onBack }} />}
      >
        <GroupedList description="控制手机窗口、主屏幕、后台卡片和页面转场的动画。">
          <ListCell
            title={
              <Switch
                label="系统动画"
                checked={saved.systemAnimations}
                onCheckedChange={(enabled) =>
                  saveSetting(() => performance.setSystemAnimations(enabled))
                }
              />
            }
          />
        </GroupedList>
        <GroupedList description="前台应用也计入，至少保留 1 个。留空则不限。超出上限时，最久未使用的应用会先退出。">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              saveLimit();
            }}
          >
            <TextField
              label="应用数量上限"
              type="text"
              inputMode="numeric"
              pattern="[0-9]+"
              placeholder="不限"
              value={limitText}
              onChange={(event) => {
                setDraft(event.target.value);
                setError("");
              }}
              accessory={
                <Button type="submit" disabled={limitText === savedLimit}>
                  保存
                </Button>
              }
            />
          </form>
        </GroupedList>
        {error ? (
          <p className="performance-error" role="alert">
            {error}
          </p>
        ) : null}
      </Page>
      {confirming && (
        <Alert
          active={active}
          title={affected.length ? `将退出 ${affected.length} 个应用` : "保存应用上限？"}
          onDismiss={() => setConfirming(false)}
          actions={[
            { label: "取消", onClick: () => setConfirming(false) },
            { label: affected.length ? "保存并退出" : "保存", onClick: saveLimit },
          ]}
        >
          {affected.length
            ? `${affected.join("、")}\n\n未保存的草稿可能丢失，生成任务可能中断。`
            : "当前无需退出应用。"}
        </Alert>
      )}
    </>
  );
}

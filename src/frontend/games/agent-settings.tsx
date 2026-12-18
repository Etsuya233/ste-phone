import { useState, useSyncExternalStore } from "react";
import type { GameAgentOptions, GameModelPreference } from "../../apps/settings/public.ts";
import { Button, GroupedList, ListCell } from "../foundation/foundation.tsx";

interface Setting {
  field: keyof GameAgentOptions;
  title: string;
  unit: string;
  automatic?: string;
}
const settings: Setting[] = [
  { field: "requestLimit", title: "每轮模型请求上限", unit: " 次", automatic: "不限" },
  { field: "maxTokens", title: "单次最大输出 Token", unit: "", automatic: "跟随 API" },
  { field: "retries", title: "请求失败重试次数", unit: " 次" },
  { field: "retrySeconds", title: "重试间隔", unit: " 秒" },
];

export function AgentSettings({ preferences }: { preferences: GameModelPreference }) {
  const [editing, setEditing] = useState<keyof GameAgentOptions>();
  return (
    <GroupedList>
      {settings.map((setting) => (
        <SettingRow
          key={setting.field}
          setting={setting}
          preferences={preferences}
          open={editing === setting.field}
          toggle={() => setEditing(editing === setting.field ? undefined : setting.field)}
        />
      ))}
    </GroupedList>
  );
}

function SettingRow({
  setting,
  preferences,
  open,
  toggle,
}: {
  setting: Setting;
  preferences: GameModelPreference;
  open: boolean;
  toggle: () => void;
}) {
  const { field, title, unit, automatic } = setting;
  const value = useSyncExternalStore(
    preferences.subscribe,
    () => preferences.getAgentOptions()[field],
  );
  const [error, setError] = useState("");
  function save(next: number | null) {
    try {
      preferences.setAgentOptions({ [field]: next });
      toggle();
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  return (
    <>
      <ListCell
        title={title}
        value={value === null ? automatic : value + unit}
        onClick={() => {
          setError("");
          toggle();
        }}
      />
      {open && (
        <div className="games-limit">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              save(Number(new FormData(event.currentTarget).get("value")));
            }}
          >
            <input
              name="value"
              aria-label={title}
              type="number"
              min={automatic ? 1 : 0}
              step={field === "retrySeconds" ? "any" : 1}
              required
              inputMode={field === "retrySeconds" ? "decimal" : "numeric"}
              defaultValue={value ?? ""}
            />
            <Button type="submit">保存</Button>
            {automatic && <Button onClick={() => save(null)}>{automatic}</Button>}
          </form>
          {error && <p role="alert">{error}</p>}
        </div>
      )}
    </>
  );
}

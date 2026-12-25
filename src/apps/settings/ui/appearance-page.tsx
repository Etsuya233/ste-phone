import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import { Notice } from "../../../frontend/foundation/notice.tsx";
import { useId, useState, useSyncExternalStore } from "react";
import {
  systemThemeCatalog,
  systemChoices,
  type AppearanceSettings,
  type ColorScheme,
  deviceOptions,
  type DeviceChoice,
  type DisplayMode,
  type ThemeAccentPreset,
} from "../public.ts";
import { AppPage } from "../../../frontend/foundation/app-page.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { RadioCell } from "../../../frontend/foundation/radio-cell.tsx";
import { SegmentedControl } from "../../../frontend/foundation/segmented-control.tsx";

interface Choice<T> {
  value: T;
  label: string;
  detail: string;
}

const displayChoices: Choice<DisplayMode>[] = [
  { value: "auto", label: "自动", detail: "窄屏全屏显示，宽屏显示完整机身" },
  { value: "fullscreen", label: "全屏", detail: "隐藏边框，铺满当前窗口" },
  { value: "device", label: "真实手机", detail: "保留完整机身，按窗口大小等比缩放" },
];

const colorSchemeOptions: readonly { value: ColorScheme; label: string }[] = [
  { value: "light", label: "浅色" },
  { value: "dark", label: "深色" },
];

function AppearanceChoices<T extends string>({
  title,
  description,
  choices,
  selected,
  onSelect,
}: {
  title: string;
  description?: string;
  choices: Choice<T>[];
  selected: T;
  onSelect: (value: T) => void;
}) {
  const groupId = useId();
  return (
    <GroupedList title={title} description={description}>
      {choices.map((choice) => (
        <RadioCell
          key={choice.value}
          title={choice.label}
          subtitle={choice.detail}
          name={groupId}
          checked={selected === choice.value}
          onSelect={() => onSelect(choice.value)}
        />
      ))}
    </GroupedList>
  );
}

function AccentColorPicker({
  presets,
  selected,
  onSelect,
}: {
  presets: readonly ThemeAccentPreset[];
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const groupId = useId();
  return (
    <fieldset className="appearance-accents">
      <legend className="appearance-accents-legend">主题色</legend>
      <div className="appearance-accent-grid">
        {presets.map((preset) => (
          <label key={preset.id} className="appearance-accent-option">
            <input
              type="radio"
              name={groupId}
              value={preset.id}
              aria-label={preset.label}
              checked={selected === preset.id}
              onChange={() => onSelect(preset.id)}
            />
            <span className="appearance-accent-card">
              <span
                className="appearance-accent-swatch"
                style={{
                  backgroundColor: preset.swatch,
                  color: preset.swatchInk ?? "#ffffff",
                }}
                aria-hidden="true"
              >
                <span className="appearance-accent-mark">✓</span>
              </span>
              <span className="appearance-accent-name">{preset.label}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function AppearancePage({
  appearance,
  onTiles,
  onBack,
}: {
  appearance: AppearanceSettings;
  onTiles: () => void;
  onBack: () => void;
}) {
  const saved = useSyncExternalStore(appearance.subscribe, appearance.getSnapshot);
  const [error, setError] = useState("");
  const currentSpec = systemThemeCatalog[saved.systemStyle];
  const recommended = deviceOptions.find(({ value }) => value === currentSpec.defaultDevice)!;
  const deviceChoices: Choice<DeviceChoice>[] = [
    { value: "auto", label: "跟随系统风格", detail: "当前推荐 · " + recommended.label },
    ...deviceOptions,
  ];
  const hasThemeOptions = currentSpec.supportsColorScheme || Boolean(currentSpec.accents?.length);

  function saveSelection(save: () => void) {
    try {
      save();
      setError("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    }
  }
  return (
    <AppPage className="appearance-page" title="外观" back={{ label: "设置", onClick: onBack }}>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <AppearanceChoices
        title="系统风格"
        description="选择后立即应用，当前页面与应用内容保留。"
        choices={systemChoices}
        selected={saved.systemStyle}
        onSelect={(style) => saveSelection(() => appearance.setSystemStyle(style))}
      />
      {hasThemeOptions ? (
        <GroupedList
          title="主题个性化"
          description="每种风格的明暗与主题色会分别记住，切换风格不会丢失。"
        >
          {currentSpec.supportsColorScheme ? (
            <SegmentedControl
              hideLabel
              label="外观明暗"
              value={saved.colorScheme}
              options={colorSchemeOptions}
              onValueChange={(scheme) => saveSelection(() => appearance.setColorScheme(scheme))}
            />
          ) : null}
          {saved.systemStyle === "metro" && (
            <ListCell title="瓷砖外观" subtitle="透视壁纸、主题色强度和阴影" onClick={onTiles} />
          )}
          {currentSpec.accents?.length ? (
            <AccentColorPicker
              presets={currentSpec.accents}
              selected={saved.accentColor}
              onSelect={(accent) => saveSelection(() => appearance.setAccentColor(accent))}
            />
          ) : null}
        </GroupedList>
      ) : null}
      <AppearanceChoices
        title="手机外形"
        description="可固定机身外形。导航和解锁方式始终跟随系统风格。"
        choices={deviceChoices}
        selected={saved.deviceModel}
        onSelect={(model) => saveSelection(() => appearance.setDeviceModel(model))}
      />
      <AppearanceChoices
        title="显示模式"
        choices={displayChoices}
        selected={saved.displayMode}
        onSelect={(mode) => saveSelection(() => appearance.setDisplayMode(mode))}
      />
    </AppPage>
  );
}

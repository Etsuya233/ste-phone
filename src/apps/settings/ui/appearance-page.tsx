import { useId, useState, useSyncExternalStore } from "react";
import {
  systemThemeCatalog,
  type AppearanceSettings,
  type ColorScheme,
  type DeviceModel,
  type DisplayMode,
  type SystemStyle,
  type ThemeAccentPreset,
} from "../public.ts";
import { Page } from "../../../frontend/foundation/page.tsx";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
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
const deviceChoices: Choice<DeviceModel>[] = [
  { value: "iphone-6s", label: "iPhone 6s", detail: "经典边框与实体 Home 键" },
  { value: "iphone-17", label: "iPhone 17", detail: "全面屏与灵动岛" },
];
const systemChoices: Choice<SystemStyle>[] = [
  { value: "classic", label: "经典 iOS", detail: "简洁的平面控件与导航" },
  { value: "ios26", label: "iOS 26", detail: "圆润分组与玻璃质感" },
  { value: "material3", label: "Material 3", detail: "柔和色阶、胶囊控件，支持浅深与主题色" },
  { value: "ios6", label: "iOS 6", detail: "拟物竖纹底板、立体光泽控件与玻璃托架" },
  { value: "aero", label: "Frutiger Aero", detail: "通透琉璃玻璃、水漾光泽与晶莹控件" },
  { value: "dark", label: "深空暗黑", detail: "OLED 纯黑层次、暗色磨砂与护眼对比" },
  { value: "metro", label: "Metro", detail: "零圆角磁贴与大字排版，支持浅深与主题色" },
  { value: "nothing", label: "Nothing", detail: "哑光石墨点阵、单色圆形图标与机械红点缀" },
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
        <ListCell
          key={choice.value}
          title={
            <label className="appearance-choice">
              <input
                type="radio"
                aria-label={choice.label}
                name={groupId}
                checked={selected === choice.value}
                onChange={() => onSelect(choice.value)}
              />
              <span className="ios-cell-copy">
                <span>{choice.label}</span>
                <span className="ios-cell-subtitle">{choice.detail}</span>
              </span>
              <span className="appearance-check" aria-hidden="true">
                ✓
              </span>
            </label>
          }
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
  onBack,
}: {
  appearance: AppearanceSettings;
  onBack: () => void;
}) {
  const saved = useSyncExternalStore(appearance.subscribe, appearance.getSnapshot);
  const [error, setError] = useState("");
  const currentSpec = systemThemeCatalog[saved.systemStyle];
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
    <Page
      className="appearance-page"
      navBar={<NavBar title="外观" back={{ label: "设置", onClick: onBack }} />}
    >
      {error ? (
        <p className="appearance-error" role="alert">
          {error}
        </p>
      ) : null}
      <AppearanceChoices
        title="显示模式"
        choices={displayChoices}
        selected={saved.displayMode}
        onSelect={(mode) => saveSelection(() => appearance.setDisplayMode(mode))}
      />
      <AppearanceChoices
        title="手机外形"
        description="手机外形与系统风格可以自由搭配。"
        choices={deviceChoices}
        selected={saved.deviceModel}
        onSelect={(model) => saveSelection(() => appearance.setDeviceModel(model))}
      />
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
              label="外观明暗"
              value={saved.colorScheme}
              options={colorSchemeOptions}
              onValueChange={(scheme) => saveSelection(() => appearance.setColorScheme(scheme))}
            />
          ) : null}
          {currentSpec.accents?.length ? (
            <AccentColorPicker
              presets={currentSpec.accents}
              selected={saved.accentColor}
              onSelect={(accent) => saveSelection(() => appearance.setAccentColor(accent))}
            />
          ) : null}
        </GroupedList>
      ) : null}
    </Page>
  );
}

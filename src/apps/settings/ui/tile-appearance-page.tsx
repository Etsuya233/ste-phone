import { useState, useSyncExternalStore, type CSSProperties } from "react";
import {
  classicTiles,
  tilePresets,
  type TileAppearance,
  type TileShadow,
} from "../../../core/launcher/tile-appearance.ts";
import type { Tile, TileLayout } from "../../../core/launcher/tiles.ts";
import { tileStyle, tileAppearanceStyle } from "../../../frontend/apps/home/metro-appearance.ts";
import { MetroFaceContent } from "../../../frontend/apps/home/metro-face.tsx";
import { AppPage } from "../../../frontend/foundation/app-page.tsx";
import { Button } from "../../../frontend/foundation/button.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import { Notice } from "../../../frontend/foundation/notice.tsx";
import { RangeField } from "../../../frontend/foundation/range-field.tsx";
import { Switch } from "../../../frontend/foundation/switch.tsx";
import type { PhoneSettingsService } from "../settings-service.ts";

const samples: Tile[] = [
  { app: "settings", size: "medium", x: 0, y: 0 },
  { app: "wechat", size: "wide", x: 2, y: 0 },
];

function TilePreview({ layout, url }: { layout: TileLayout; url?: string }) {
  return (
    <div className="metro-start tile-sample" aria-hidden="true">
      <div
        className="metro-grid"
        data-wallpaper={layout.wallpaper}
        style={
          {
            ...tileAppearanceStyle(layout.appearance),
            "--picture": url ? `url(${JSON.stringify(url)})` : undefined,
          } as CSSProperties
        }
      >
        {samples.map((tile) => (
          <div className="metro-slot" key={tile.app} data-size={tile.size} style={tileStyle(tile)}>
            <div className="metro-tile">
              <span className="metro-face">
                <MetroFaceContent
                  tile={tile}
                  item={
                    tile.app === "wechat"
                      ? { title: "周末出游", text: "明天一起去看日落吧。" }
                      : undefined
                  }
                />
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ShadowControls({
  label,
  shadow,
  onChange,
}: {
  label: string;
  shadow: TileShadow;
  onChange: (value: TileShadow) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  function slider(key: "opacity" | "blur" | "x" | "y", title: string, min: number, max: number) {
    return (
      <RangeField
        label={title}
        aria-label={label + title}
        min={min}
        max={max}
        value={shadow[key]}
        valueText={shadow[key] + (key === "opacity" ? "%" : " px")}
        onValueChange={(value) => onChange({ ...shadow, [key]: value })}
      />
    );
  }
  return (
    <GroupedList>
      <Switch
        label={label}
        checked={shadow.enabled}
        onCheckedChange={(enabled) => onChange({ ...shadow, enabled })}
      />
      {shadow.enabled && (
        <>
          {slider("opacity", "不透明度", 0, 100)}
          {slider("blur", "模糊半径", 0, 20)}
          <ListCell
            title={expanded ? "收起更多选项" : "更多选项"}
            label={label + "更多选项"}
            onClick={() => setExpanded(!expanded)}
          />
          {expanded && (
            <>
              <ListCell
                title="阴影颜色"
                accessory={
                  <input
                    type="color"
                    aria-label={label + "颜色"}
                    value={shadow.color}
                    onChange={(e) => onChange({ ...shadow, color: e.currentTarget.value })}
                  />
                }
              />
              {slider("x", "水平偏移", -10, 10)}
              {slider("y", "垂直偏移", -10, 10)}
            </>
          )}
        </>
      )}
    </GroupedList>
  );
}

export function TileAppearancePage({
  settings,
  onBack,
}: {
  settings: PhoneSettingsService;
  onBack: () => void;
}) {
  const { homeScreen, wallpaper } = settings;
  const layout = useSyncExternalStore(homeScreen.subscribe, homeScreen.getTiles);
  const { url } = useSyncExternalStore(wallpaper.subscribe, wallpaper.getSnapshot);
  const appearance = layout.appearance ?? classicTiles;
  const [error, setError] = useState("");
  function save(change: Partial<Pick<TileLayout, "appearance" | "wallpaper">>) {
    try {
      homeScreen.saveTiles({ ...homeScreen.getTiles(), ...change });
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  function update(change: Partial<TileAppearance>) {
    save({ appearance: { ...appearance, ...change } });
  }
  return (
    <AppPage className="tile-appearance" title="瓷砖外观" back={{ label: "外观", onClick: onBack }}>
      <div className="tile-preview-bar">
        <TilePreview layout={layout} url={url} />
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="tile-presets">
        {tilePresets.map((preset) => (
          <Button
            key={preset.label}
            onClick={() => save({ wallpaper: true, appearance: preset.appearance })}
          >
            {preset.label}
          </Button>
        ))}
      </div>
      <GroupedList title="瓷砖背景">
        <Switch
          label="透视壁纸"
          checked={layout.wallpaper}
          onCheckedChange={(wallpaper) => save({ wallpaper })}
        />
        {layout.wallpaper && (
          <>
            <RangeField
              label="主题色强度"
              min={0}
              max={100}
              value={appearance.tint}
              valueText={appearance.tint + "%"}
              onValueChange={(tint) => update({ tint })}
            />
            <RangeField
              label="黑色遮罩强度"
              min={0}
              max={100}
              value={appearance.shade}
              valueText={appearance.shade + "%"}
              onValueChange={(shade) => update({ shade })}
            />
          </>
        )}
      </GroupedList>
      <ShadowControls
        label="图标阴影"
        shadow={appearance.icon}
        onChange={(icon) => update({ icon })}
      />
      <ShadowControls
        label="文字阴影"
        shadow={appearance.text}
        onChange={(text) => update({ text })}
      />
      <GroupedList>
        <ListCell
          title="恢复默认设置"
          onClick={() => save({ wallpaper: false, appearance: classicTiles })}
        />
      </GroupedList>
    </AppPage>
  );
}

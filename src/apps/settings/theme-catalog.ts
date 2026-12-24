import type { DeviceModel } from "./public.ts";

export const systemStyles = [
  "classic",
  "ios26",
  "material3",
  "ios6",
  "aero",
  "dark",
  "metro",
  "nothing",
] as const;
export type SystemStyle = (typeof systemStyles)[number];

export const systemChoices: { value: SystemStyle; label: string; detail: string }[] = [
  { value: "classic", label: "经典 iOS", detail: "简洁的平面控件与导航" },
  { value: "ios26", label: "iOS 26", detail: "圆润分组与玻璃质感" },
  { value: "material3", label: "Material 3", detail: "柔和色阶、胶囊控件，支持浅深与主题色" },
  { value: "ios6", label: "iOS 6", detail: "拟物竖纹底板、立体光泽控件与玻璃托架" },
  { value: "aero", label: "Frutiger Aero", detail: "通透琉璃玻璃、水漾光泽与晶莹控件" },
  { value: "dark", label: "深空暗黑", detail: "OLED 纯黑层次、暗色磨砂与护眼对比" },
  { value: "metro", label: "Metro", detail: "大字横滑导航、翻页动画与底部操作栏" },
  { value: "nothing", label: "Nothing", detail: "哑光石墨点阵、单色圆形图标与机械红点缀" },
];

export function isSystemStyle(value: unknown): value is SystemStyle {
  return systemStyles.some((style) => style === value);
}

export const colorSchemes = ["light", "dark"] as const;
export type ColorScheme = (typeof colorSchemes)[number];

export function isColorScheme(value: unknown): value is ColorScheme {
  return colorSchemes.some((scheme) => scheme === value);
}

export interface ThemeAccentPreset {
  readonly id: string;
  readonly label: string;
  readonly swatch: string;
  readonly swatchInk?: string;
}

export interface SystemThemeSpec {
  readonly id: SystemStyle;
  readonly defaultDevice: DeviceModel;
  readonly defaultColorScheme: ColorScheme;
  readonly supportsColorScheme: boolean;
  readonly defaultAccent?: string;
  readonly accents?: readonly ThemeAccentPreset[];
}

export const material3AccentPresets: readonly ThemeAccentPreset[] = [
  { id: "mint", label: "薄荷绿", swatch: "#006c4c" },
  { id: "ocean", label: "海盐蓝", swatch: "#0061a4" },
  { id: "violet", label: "紫藤紫", swatch: "#6750a4" },
  { id: "terracotta", label: "暖陶橘", swatch: "#9a4522" },
  { id: "rose", label: "樱花粉", swatch: "#984061" },
  { id: "sage", label: "鼠尾草", swatch: "#4c662b" },
];

export const metroAccentPresets: readonly ThemeAccentPreset[] = [
  { id: "cobalt", label: "钴蓝", swatch: "#1ba1e2" },
  { id: "emerald", label: "翠绿", swatch: "#339933" },
  { id: "magenta", label: "洋红", swatch: "#d80073" },
  { id: "violet", label: "紫罗兰", swatch: "#8b3dff" },
  { id: "crimson", label: "猩红", swatch: "#e51400" },
  { id: "orange", label: "橙红", swatch: "#fa6800" },
  { id: "amber", label: "琥珀", swatch: "#f0a30a", swatchInk: "#111111" },
  { id: "teal", label: "青碧", swatch: "#00aba9" },
];

export const systemThemeCatalog: Record<SystemStyle, SystemThemeSpec> = {
  classic: {
    id: "classic",
    defaultDevice: "iphone-6s",
    defaultColorScheme: "light",
    supportsColorScheme: false,
  },
  ios26: {
    id: "ios26",
    defaultDevice: "iphone-17",
    defaultColorScheme: "light",
    supportsColorScheme: false,
  },
  material3: {
    id: "material3",
    defaultDevice: "iphone-17",
    defaultColorScheme: "light",
    supportsColorScheme: true,
    defaultAccent: "mint",
    accents: material3AccentPresets,
  },
  ios6: {
    id: "ios6",
    defaultDevice: "iphone-6s",
    defaultColorScheme: "light",
    supportsColorScheme: false,
  },
  aero: {
    id: "aero",
    defaultDevice: "iphone-6s",
    defaultColorScheme: "light",
    supportsColorScheme: false,
  },
  dark: {
    id: "dark",
    defaultDevice: "iphone-17",
    defaultColorScheme: "dark",
    supportsColorScheme: false,
  },
  metro: {
    id: "metro",
    defaultDevice: "lumia",
    defaultColorScheme: "dark",
    supportsColorScheme: true,
    defaultAccent: "cobalt",
    accents: metroAccentPresets,
  },
  nothing: {
    id: "nothing",
    defaultDevice: "iphone-17",
    defaultColorScheme: "dark",
    supportsColorScheme: false,
  },
};

export function isAccentSupported(style: SystemStyle): boolean {
  return Boolean(systemThemeCatalog[style].accents?.length);
}

export function isValidAccentForStyle(style: SystemStyle, value: unknown): value is string {
  const accents = systemThemeCatalog[style].accents;
  if (!accents || typeof value !== "string") {
    return false;
  }
  return accents.some((preset) => preset.id === value);
}

export function resolveThemeColorScheme(
  style: SystemStyle,
  overrides?: Partial<Record<SystemStyle, ColorScheme>>,
): ColorScheme {
  const spec = systemThemeCatalog[style];
  const saved = overrides?.[style];
  if (spec.supportsColorScheme && saved && isColorScheme(saved)) {
    return saved;
  }
  return spec.defaultColorScheme;
}

export function resolveThemeAccent(
  style: SystemStyle,
  overrides?: Partial<Record<SystemStyle, string>>,
): string | null {
  const spec = systemThemeCatalog[style];
  if (!spec.accents || !spec.defaultAccent) {
    return null;
  }
  const saved = overrides?.[style];
  if (saved && isValidAccentForStyle(style, saved)) {
    return saved;
  }
  return spec.defaultAccent;
}

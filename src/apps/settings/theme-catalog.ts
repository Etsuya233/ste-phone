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

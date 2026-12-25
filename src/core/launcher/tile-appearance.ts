export interface TileShadow {
  readonly enabled: boolean;
  readonly color: string;
  readonly opacity: number;
  readonly blur: number;
  readonly x: number;
  readonly y: number;
}

export interface TileAppearance {
  readonly tint: number;
  readonly shade: number;
  readonly icon: TileShadow;
  readonly text: TileShadow;
}

export const classicTiles: TileAppearance = {
  tint: 43,
  shade: 33,
  icon: { enabled: false, color: "#000000", opacity: 55, blur: 4, x: 0, y: 2 },
  text: { enabled: false, color: "#000000", opacity: 80, blur: 3, x: 0, y: 1 },
};

export const clearTiles: TileAppearance = {
  tint: 0,
  shade: 0,
  icon: { ...classicTiles.icon, enabled: true },
  text: { ...classicTiles.text, enabled: true },
};

export const tilePresets = [
  { label: "经典 Lumia", appearance: classicTiles },
  {
    label: "轻透",
    appearance: {
      tint: 15,
      shade: 12,
      icon: { ...clearTiles.icon, opacity: 35 },
      text: { ...clearTiles.text, opacity: 60 },
    },
  },
  { label: "完全穿透", appearance: clearTiles },
];

function integer(value: number, min: number, max: number) {
  return Number.isInteger(value) && value >= min && value <= max;
}
function validShadow(shadow: TileShadow) {
  return (
    shadow &&
    typeof shadow.enabled === "boolean" &&
    typeof shadow.color === "string" &&
    /^#[0-9a-f]{6}$/i.test(shadow.color) &&
    integer(shadow.opacity, 0, 100) &&
    integer(shadow.blur, 0, 20) &&
    integer(shadow.x, -10, 10) &&
    integer(shadow.y, -10, 10)
  );
}
export function validateTileAppearance(value: TileAppearance) {
  if (
    !value ||
    !integer(value.tint, 0, 100) ||
    !integer(value.shade, 0, 100) ||
    !validShadow(value.icon) ||
    !validShadow(value.text)
  ) {
    throw new Error("磁贴外观无效");
  }
}
